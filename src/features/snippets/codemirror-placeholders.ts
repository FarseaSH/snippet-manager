import { StateEffect, StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { missingPlaceholderSegments, type MissingPlaceholder } from '../../core/placeholders';
import { missingPlaceholderElement } from './missing-placeholder-dom';

export const missingPlaceholdersEffect = StateEffect.define<readonly MissingPlaceholder[]>();
class MissingWidget extends WidgetType {
  constructor(readonly field: MissingPlaceholder, readonly label: boolean) { super(); }
  eq(other: MissingWidget) { return this.label === other.label && this.field.name === other.field.name && this.field.type === other.field.type && this.field.date === other.field.date && this.field.time === other.field.time; }
  toDOM() { return this.label ? missingPlaceholderElement(this.field) : document.createElement('span'); }
  ignoreEvent() { return false; }
}
const decorations = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(missingPlaceholdersEffect)) {
      const code = transaction.state.doc.toString();
      return Decoration.set(missingPlaceholderSegments(code, effect.value).filter(part => part.from >= 0 && part.to <= code.length && part.from < part.to).map(part => Decoration.replace({ widget: new MissingWidget(part, part.label) }).range(part.from, part.to)), true);
    }
    return transaction.docChanged ? Decoration.none : value;
  },
  provide: field => [EditorView.decorations.from(field), EditorView.atomicRanges.of(view => view.state.field(field))],
});
export const missingPlaceholderDecorations = [decorations];
