/** What the panel is showing, when the source can name it. */
export interface CodeBlockProps {
  lines: string[]
  /**
   * The fence's language, drawn as the panel's label.
   *
   * Optional because a fence does not have to declare one. There is no
   * filename: markdown has nowhere to put one, and inventing a name for a
   * snippet would be labelling it with a file that does not exist.
   */
  language?: string
}
