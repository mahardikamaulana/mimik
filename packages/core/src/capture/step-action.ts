export type StepAction =
  | 'click'
  | 'auxclick'
  | 'input'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'drag'
  | 'navigate'
  | 'capture'
  | `keydown:${string}`;
