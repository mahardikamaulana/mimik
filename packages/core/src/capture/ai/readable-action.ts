export function readableAction(action: string): string {
  if (action === 'capture') return 'nothing was clicked or typed; say what to look at';
  return action === 'auxclick' ? 'right-click' : action;
}
