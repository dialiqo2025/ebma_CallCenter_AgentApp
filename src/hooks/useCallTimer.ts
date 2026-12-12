import { useEffect, useState } from "react";

export function useCallTimer(active: boolean) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!active) {
      setSeconds(0);
      return;
    }

    const interval = setInterval(() => setSeconds((current) => current + 1), 1000);
    return () => clearInterval(interval);
  }, [active]);

  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const displaySeconds = String(seconds % 60).padStart(2, "0");

  return {
    seconds,
    label: `${minutes}:${displaySeconds}`,
  };
}
