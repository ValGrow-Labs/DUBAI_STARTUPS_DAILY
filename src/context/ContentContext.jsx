import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { setArticles } from "@/data/articles";
import { LogoMark } from "@/components/Logo";

export const ARTICLES_KEY = ["articles"];

// How long the first paint waits for Central CMS stories. Later ones are merged in when they arrive.
const CMS_WAIT_MS = 1000;

/**
 * Loads stories from the local CMS API and swaps them into the shared data module.
 * If the API is unreachable or returns empty, the site falls back to the bundled local stories.
 * Central CMS stories are merged into the public lists here only; the admin reads ARTICLES_KEY alone.
 */
export const ContentProvider = ({ children }) => {
  const { data, status, dataUpdatedAt } = useQuery({
    queryKey: ARTICLES_KEY,
    queryFn: api.articles,
    retry: 0,
    staleTime: 30_000,
  });
  const cms = useQuery({
    queryKey: ["cms-articles"],
    queryFn: api.cmsArticles,
    retry: 0,
    staleTime: 60_000,
  });
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaited(true), CMS_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  if (status === "pending" || (cms.status === "pending" && !waited)) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-bg" aria-busy="true" aria-label="Loading">
        <LogoMark size={44} className="animate-pulse" />
      </div>
    );
  }

  setArticles(Array.isArray(data) && data.length > 0 ? data : null, cms.data);
  const cmsKey = cms.data?.length ? cms.dataUpdatedAt : 0;

  // re-key so every page re-reads the list after the CMS changes it
  return (
    <div key={`${dataUpdatedAt}:${cmsKey}`} className="contents">
      {children}
    </div>
  );
};

export default ContentProvider;
