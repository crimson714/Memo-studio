import { useEffect, useState } from 'react';
import {
  LOCAL_MEDIA_PREFIX,
  resolveMediaPlayableUrl,
} from '../services/mediaStore';

export function useResolvedMediaUrl(url?: string): {
  resolvedUrl: string | undefined;
  resolving: boolean;
} {
  const isLocalRef = Boolean(url && url.startsWith(LOCAL_MEDIA_PREFIX));
  const [localObjectUrl, setLocalObjectUrl] = useState<string | undefined>(undefined);
  const [resolving, setResolving] = useState(isLocalRef);

  useEffect(() => {
    if (!url || !url.startsWith(LOCAL_MEDIA_PREFIX)) {
      setLocalObjectUrl(undefined);
      setResolving(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | undefined;
    setResolving(true);

    resolveMediaPlayableUrl(url)
      .then((nextUrl) => {
        if (cancelled) {
          if (nextUrl && nextUrl.startsWith('blob:')) {
            URL.revokeObjectURL(nextUrl);
          }
          return;
        }
        createdUrl = nextUrl;
        setLocalObjectUrl(nextUrl);
      })
      .finally(() => {
        if (!cancelled) {
          setResolving(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdUrl && createdUrl.startsWith('blob:')) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [url]);

  return {
    resolvedUrl: isLocalRef ? localObjectUrl : url,
    resolving,
  };
}

export function ResolvedAudioPlayer({
  src,
  className = 'w-full h-9',
}: {
  src: string;
  className?: string;
}) {
  const { resolvedUrl, resolving } = useResolvedMediaUrl(src);

  if (resolving) {
    return (
      <span className="text-xs text-[#8e6575] dark:text-[#d1bcc5]">
        Loading voice note…
      </span>
    );
  }

  if (!resolvedUrl) {
    return (
      <span className="text-xs text-[#8e6575] dark:text-[#d1bcc5]">
        Voice recording is only stored on the device where it was recorded.
      </span>
    );
  }

  return <audio controls src={resolvedUrl} className={className} />;
}
