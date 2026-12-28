export function readableAction(action: string): string {
  if (action === 'capture')
    return 'nothing was clicked or typed; say what to check on the screen, naming the fields that matter';
  return action === 'auxclick' ? 'right-click' : action;
}
