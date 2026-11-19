import { Button, ColorSwatch, Group, Menu, Text, Tooltip } from "@mantine/core";
import {
  ALIGNMENTS,
  BOLD_WRAP,
  BRAND_COLORS,
  alignWrap,
  colorWrap,
} from "./blockSnippets";

interface FormatToolbarProps {
  disabled?: boolean;
  /** Wraps the current selection (or a placeholder) in open/close. */
  onWrap: (open: string, close: string, placeholder?: string) => void;
}

/**
 * Formatting for the HTML body: bold, colour and alignment. Images are inserted
 * from the catalogue picker in InsertBlocks.
 *
 * Everything here writes INLINE style attributes, because that is the only kind
 * of styling that survives a mail client. There is no stylesheet to put a class
 * in, so a toolbar that emitted `<b class="titulo">` would be producing markup
 * that renders as nothing.
 */
export function FormatToolbar({ disabled, onWrap }: FormatToolbarProps) {
  return (
    <Group gap="xs" align="center" wrap="wrap">
      <Text size="xs" c="dimmed">
        Formato:
      </Text>

      <Tooltip label="Negrita sobre lo seleccionado" withArrow>
        <Button
          size="compact-xs"
          variant="default"
          disabled={disabled}
          onClick={() => onWrap(BOLD_WRAP.open, BOLD_WRAP.close)}
          fw={700}
        >
          N
        </Button>
      </Tooltip>

      <Menu shadow="md" width={220} position="bottom-start">
        <Menu.Target>
          <Button size="compact-xs" variant="default" disabled={disabled}>
            Color ▾
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Paleta de la marca</Menu.Label>
          {BRAND_COLORS.map((color) => (
            <Menu.Item
              key={color.value}
              leftSection={<ColorSwatch color={color.value} size={14} withShadow />}
              onClick={() => {
                const wrap = colorWrap(color.value);
                onWrap(wrap.open, wrap.close);
              }}
            >
              <Text size="xs">{color.label}</Text>
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>

      <Menu shadow="md" width={180} position="bottom-start">
        <Menu.Target>
          <Button size="compact-xs" variant="default" disabled={disabled}>
            Alinear ▾
          </Button>
        </Menu.Target>
        <Menu.Dropdown>
          {ALIGNMENTS.map((alignment) => (
            <Menu.Item
              key={alignment.value}
              onClick={() => {
                const wrap = alignWrap(alignment.value);
                onWrap(wrap.open, wrap.close, "contenido");
              }}
            >
              <Text size="xs">{alignment.label}</Text>
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Group>
  );
}
