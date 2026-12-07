import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { ToastStack } from 'motion-brew/toast-stack';

/**
 * motion-brew's ToastStack always draws an "You are all caught up" placeholder when it has no toasts, and it starts
 * with sample toasts unless `initial` is given. This wrapper keeps the stack mounted (so the ref works), starts it
 * empty, and hides the whole stack while no toast is showing. Same handle as ToastStack: push, dismiss, clear.
 */
export const Toasts = forwardRef(function Toasts({ className }, ref) {
  const stack = useRef(null);
  const [count, setCount] = useState(0);

  useImperativeHandle(
    ref,
    () => ({
      push: (toast) => {
        setCount((c) => c + 1);
        return stack.current.push(toast);
      },
      dismiss: (id) => stack.current.dismiss(id),
      clear: () => stack.current.clear(),
    }),
    [],
  );

  return (
    <div hidden={count === 0} className={className}>
      <ToastStack
        ref={stack}
        initial={[]}
        triggers={false}
        onDismiss={() => setCount((c) => Math.max(0, c - 1))}
      />
    </div>
  );
});
