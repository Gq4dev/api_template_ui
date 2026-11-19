import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useUpdateDraft } from "../../../queries/useUpdateDraft";
import { useVersionContent } from "../../../queries/useVersionContent";
import { useVariableCatalogue } from "../../../queries/useVariableCatalogue";
import { useJinjaPreview } from "../../../queries/useJinjaPreview";
import { toUiError } from "../../../lib/errors";
import type { PreviewVariant } from "../../../preview/protocol";
import { PageHeader } from "../../../app/PageHeader";
import { CreateForm } from "../create/CreateForm";
import { useDesignMode } from "../create/useDesignMode";
import {
  EMPTY_CREATE_FORM_VALUES,
  buildStarterTemplate,
  mapValidationDetails,
  validateCreateForm,
  type CreateFormFieldErrors,
  type CreateFormValues,
} from "../create/createForm.logic";

const AUTHOR_EMAIL_STORAGE_KEY = "api_template_ui.authorEmail";

function readStoredAuthorEmail(): string {
  try {
    return window.localStorage.getItem(AUTHOR_EMAIL_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

/**
 * Rewrite a DRAFT in place. Reuses CreateForm in "edit" mode — the authoring
 * surface (variable catalogue, starter template, preview) is the same job, and
 * having two of it would guarantee they drift.
 *
 * The route is only reachable from a DRAFT row, but that is a UI convention, not
 * a guarantee: someone can paste the URL. So this screen checks the loaded
 * version's status itself and refuses rather than letting the author write a
 * whole revision that the API will reject with a 409 on save.
 */
export function EditDraftPage() {
  const params = useParams<{ templateKey: string; version: string }>();
  const templateKey = params.templateKey ?? "";
  const version = Number(params.version);

  const contentQuery = useVersionContent(templateKey, version);
  const mutation = useUpdateDraft();

  const [values, setValues] = useState<CreateFormValues>(EMPTY_CREATE_FORM_VALUES);
  const [fieldErrors, setFieldErrors] = useState<CreateFormFieldErrors>({});
  const [generalErrors, setGeneralErrors] = useState<string[]>([]);
  const [networkErrorMessage, setNetworkErrorMessage] = useState<string | null>(null);
  const [authorEmail, setAuthorEmail] = useState<string>(readStoredAuthorEmail);
  const [previewVariant, setPreviewVariant] = useState<PreviewVariant>("single");

  const previewMutation = useJinjaPreview();
  const [live, setLive] = useState(true);
  const loaded = contentQuery.data;

  // Seeds the form ONCE per version, when the stored content arrives — not on
  // mount, because the fetch resolves after the first render.
  //
  // The guard is load-bearing. Saving invalidates the whole templates key space,
  // which refetches this query and hands back a new object; without the ref, the
  // effect would fire again and reset the textarea to the server's copy. Anything
  // the author typed while the save was in flight would vanish under their
  // cursor — the one failure mode an author would never forgive.
  const seededFor = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const address = `${loaded.templateKey}:${loaded.version}`;
    if (seededFor.current === address) return;
    seededFor.current = address;

    setValues({
      action: loaded.action ?? "",
      actionType: loaded.actionType ?? "",
      // Seeded and then locked by CreateForm's edit mode, like the rest of the
      // identity. It is not sent on an update — UpdateDraftRequest carries only
      // content — but leaving it blank would show the author a form claiming
      // they are editing the generic while they are in fact editing a variant.
      collector: loaded.collector ?? "",
      templateKey: loaded.templateKey,
      html: loaded.html,
      subject: loaded.subject ?? "",
    });
  }, [loaded]);

  const action = values.action.trim();
  const actionType = values.actionType.trim();
  const catalogueReady = action !== "" && actionType !== "";
  const catalogueQuery = useVariableCatalogue(action, actionType, previewVariant);

  const canRender = catalogueReady && values.html.trim() !== "";
  const canInsertStarter =
    catalogueQuery.data?.known === true && values.html.trim() === "";

  function handleInsertStarter() {
    if (!canInsertStarter || !catalogueQuery.data) return;
    handleFieldChange("html", buildStarterTemplate(catalogueQuery.data.variables));
  }

  function handleRenderPreview() {
    if (!canRender) return;
    previewMutation.mutate({
      action,
      actionType,
      html: values.html,
      subject: values.subject.trim() || undefined,
      variant: previewVariant,
    });
  }

  // Same live preview as the create page: correcting a draft is the same act
  // of authoring, and a feedback loop that exists on one screen and not the
  // other is worse than not having it. See CreatePage for the reasoning on the
  // debounce and on depending only on the debounced values.
  const [debouncedHtml] = useDebouncedValue(values.html, 500);
  const [debouncedSubject] = useDebouncedValue(values.subject, 500);

  useEffect(() => {
    if (!live || !catalogueReady || debouncedHtml.trim() === "") return;
    previewMutation.mutate({
      action,
      actionType,
      html: debouncedHtml,
      subject: debouncedSubject.trim() || undefined,
      variant: previewVariant,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, catalogueReady, debouncedHtml, debouncedSubject, action, actionType, previewVariant]);

  const designMode = useDesignMode({
    html: values.html,
    onHtmlChange: (html) => handleFieldChange("html", html),
    request: canRender
      ? { action, actionType, subject: values.subject.trim() || undefined, variant: previewVariant }
      : null,
  });

  function handlePreviewVariantChange(next: PreviewVariant) {
    setPreviewVariant(next);
    previewMutation.reset();
  }

  function handleFieldChange<K extends keyof CreateFormValues>(
    field: K,
    value: CreateFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleAuthorEmailChange(value: string) {
    setAuthorEmail(value);
    try {
      if (value.trim()) {
        window.localStorage.setItem(AUTHOR_EMAIL_STORAGE_KEY, value.trim());
      }
    } catch {
      // Not fatal — the field just won't be prefilled next time.
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const errors = validateCreateForm(values);
    setFieldErrors(errors);
    setGeneralErrors([]);
    setNetworkErrorMessage(null);
    if (Object.keys(errors).length > 0) return;

    mutation.mutate(
      {
        templateKey,
        version,
        payload: {
          html: values.html,
          subject: values.subject.trim() || undefined,
        },
        author: authorEmail.trim() || undefined,
      },
      {
        onError: (error) => {
          const uiError = toUiError(error);

          if (uiError.kind === "VALIDATION_ERROR") {
            const { fieldErrors: mapped, generalDetails } = mapValidationDetails(
              uiError.fieldDetails ?? [],
            );
            setFieldErrors(mapped);
            setGeneralErrors(generalDetails.length ? generalDetails : [uiError.message]);
            return;
          }

          if (uiError.kind === "NETWORK") {
            setNetworkErrorMessage(uiError.message);
            return;
          }

          setGeneralErrors([uiError.message]);
        },
      },
    );
  }

  const backToList = (
    <Button component={Link} to={`/?templateKey=${encodeURIComponent(templateKey)}`}>
      Volver al listado
    </Button>
  );

  const header = (
    <PageHeader
      title="Editar borrador"
      description={
        loaded ? `${loaded.templateKey} v${loaded.version}` : `${templateKey} v${params.version ?? ""}`
      }
    />
  );

  if (contentQuery.isLoading) {
    return (
      <>
        {header}
        <Text c="dimmed">Cargando el borrador…</Text>
      </>
    );
  }

  if (contentQuery.isError || !loaded) {
    return (
      <>
        {header}
        <Alert color="red" title="No se pudo cargar esta versión" maw={720}>
          <Stack gap="sm">
            <Text size="sm">
              {contentQuery.error
                ? toUiError(contentQuery.error).message
                : "Esa versión no existe."}
            </Text>
            <Group>{backToList}</Group>
          </Stack>
        </Alert>
      </>
    );
  }

  if (loaded.status !== "DRAFT") {
    return (
      <>
        {header}
        <Alert color="yellow" title="Esta versión ya no se puede editar" maw={720}>
          <Stack gap="sm">
            <Text size="sm">
              <strong>{loaded.templateKey}</strong> v{loaded.version} está en{" "}
              {loaded.status}. El contenido publicado queda congelado, porque
              puede que ya se haya enviado algo con él. Crea una versión nueva en
              su lugar.
            </Text>
            <Group>
              {backToList}
              <Button
                variant="default"
                component={Link}
                // Carries the collector so a new version of a variant stays a
                // version of that variant instead of quietly becoming generic.
                to={`/create?templateKey=${encodeURIComponent(loaded.templateKey)}&action=${encodeURIComponent(loaded.action ?? "")}&actionType=${encodeURIComponent(loaded.actionType ?? "")}&collector=${encodeURIComponent(loaded.collector ?? "")}`}
              >
                Nueva versión
              </Button>
            </Group>
          </Stack>
        </Alert>
      </>
    );
  }

  return (
    <>
      {header}

      {mutation.isSuccess ? (
        <Alert color="green" title="Borrador guardado">
          <Stack gap="sm">
            <Text size="sm">
              Sigue siendo un borrador y sigue sin estar en vivo. Publícalo desde
              el listado cuando lo tengas listo.
            </Text>
            <Group>{backToList}</Group>
          </Stack>
        </Alert>
      ) : null}

      <CreateForm
        mode="edit"
        values={values}
        fieldErrors={fieldErrors}
        generalErrors={generalErrors}
        networkErrorMessage={networkErrorMessage}
        authorEmail={authorEmail}
        isSubmitting={mutation.isPending}
        catalogue={catalogueQuery.data ?? null}
        isCatalogueLoading={catalogueQuery.isFetching}
        catalogueReady={catalogueReady}
        canInsertStarter={canInsertStarter}
        onInsertStarter={handleInsertStarter}
        previewVariant={previewVariant}
        preview={previewMutation.data ?? null}
        // A rejected mutation is the ENGINE failing; a broken template comes
        // back as a resolved `ok: false` result the panel renders itself.
        previewEngineErrorMessage={
          previewMutation.isError ? previewMutation.error.message : null
        }
        isRendering={previewMutation.isPending}
        canRender={canRender}
        onPreviewVariantChange={handlePreviewVariantChange}
        onRenderPreview={handleRenderPreview}
        live={live}
        onLiveChange={setLive}
        design={designMode.design}
        onEnterDesign={designMode.enter}
        onFieldChange={handleFieldChange}
        onAuthorEmailChange={handleAuthorEmailChange}
        onSubmit={handleSubmit}
      />
    </>
  );
}
