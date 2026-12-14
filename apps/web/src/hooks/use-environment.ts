import { useState } from "react";

export function useEnvironment() {
  const [environment] = useState(() => {
    const isTauri = "isTauri" in window && window.isTauri === true;
    return {
      isTauri,
      isMacOSDesktop: isTauri && navigator.userAgent.includes("Macintosh"),
    };
  });

  return environment;
}
