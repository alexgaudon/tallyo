import { useEffect, useRef, useState } from "react";

/**
 * Local text input state debounced into an owning parent value. The timer is
 * owned by user input events rather than an effect, so syncing back to the
 * parent never causes an effect-driven render cascade.
 */
export function useDebouncedField<T>(
  externalValue: T,
  parse: (text: string) => T,
  format: (value: T) => string,
  onCommit: (value: T) => void,
  delay = 300,
): [string, (text: string) => void] {
  const [text, setText] = useState(() => format(externalValue));
  const lastCommittedRef = useRef(externalValue);
  const onCommitRef = useRef(onCommit);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    if (Object.is(externalValue, lastCommittedRef.current)) return;
    lastCommittedRef.current = externalValue;
    setText(format(externalValue));
  }, [externalValue, format]);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const change = (nextText: string) => {
    setText(nextText);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      const nextValue = parse(nextText);
      if (Object.is(nextValue, lastCommittedRef.current)) return;
      lastCommittedRef.current = nextValue;
      onCommitRef.current(nextValue);
    }, delay);
  };

  return [text, change];
}
