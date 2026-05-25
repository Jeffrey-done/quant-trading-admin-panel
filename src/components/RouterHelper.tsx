import React, { useEffect } from "react";

interface RouterHelperProps {
  currentSecret: string;
  setSecret: (s: string) => void;
  currentPage: "setup" | "login" | "panel";
  setPage: (p: "setup" | "login" | "panel") => void;
  isInitialized: boolean;
}

export default function RouterHelper({
  currentSecret,
  setSecret,
  currentPage,
  setPage,
  isInitialized
}: RouterHelperProps) {
  // Sync state and browser URL address bar quietly in the background
  useEffect(() => {
    const nextPath = `/${currentSecret}/${currentPage}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, "", nextPath);
    }
  }, [currentSecret, currentPage]);

  return null;
}
