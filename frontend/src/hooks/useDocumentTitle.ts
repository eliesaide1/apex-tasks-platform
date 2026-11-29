import { useEffect } from "react";

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Apex Tasks` : "Apex Tasks";
  }, [title]);
}
