'use client';

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { ClientError, request } from './api';

type ResourceState<T> = {
  url: string | null;
  data: T | null;
  error: ClientError | null;
  loading: boolean;
};

export function useResource<T>(url: string | null) {
  const [state, setState] = useState<ResourceState<T>>({
    url,
    data: null,
    error: null,
    loading: Boolean(url),
  });

  useEffect(() => {
    if (!url) return;
    let active = true;
    const controller = new AbortController();

    request<T>(url, { signal: controller.signal })
      .then((result) => {
        if (!active) return;
        setState({ url, data: result, error: null, loading: false });
      })
      .catch((e) => {
        if (!active || controller.signal.aborted) return;
        const err =
          e instanceof ClientError
            ? e
            : new ClientError('Bağlantını kontrol et.', 0, 'NETWORK');
        setState((prev) => ({
          url,
          data: prev.url === url ? prev.data : null,
          error: err,
          loading: false,
        }));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [url]);

  const refresh = useCallback(async () => {
    if (!url) return;
    try {
      const result = await request<T>(url);
      setState({ url, data: result, error: null, loading: false });
    } catch (e) {
      const err =
        e instanceof ClientError
          ? e
          : new ClientError('Bağlantını kontrol et.', 0, 'NETWORK');
      setState((prev) => ({
        url,
        data: prev.url === url ? prev.data : null,
        error: err,
        loading: false,
      }));
    }
  }, [url]);

  const setData: Dispatch<SetStateAction<T | null>> = useCallback(
    (updater) => {
      setState((prev) => {
        const current = prev.url === url ? prev.data : null;
        return {
          url,
          data:
            typeof updater === 'function'
              ? (updater as (value: T | null) => T | null)(current)
              : updater,
          error: prev.url === url ? prev.error : null,
          loading: false,
        };
      });
    },
    [url],
  );

  const isCurrent = state.url === url;
  return {
    data: url && isCurrent ? state.data : null,
    error: url && isCurrent ? state.error : null,
    loading: url ? !isCurrent || state.loading : false,
    refresh,
    setData,
  };
}

export function ResourceError({ error, retry }: { error: ClientError; retry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-gray-200 bg-white p-6 space-y-3">
      <h2 className="text-xl font-bold">
        {error.status === 401
          ? 'Öğrenci hesabınla giriş yap'
          : error.status === 403
            ? 'Bu alana erişimin yok'
            : 'İşlem tamamlanamadı'}
      </h2>
      <p>{error.message}</p>
      {error.status === 401 ? (
        <a href="/giris" className="campus-button campus-button--primary campus-button--md">
          Giriş yap
        </a>
      ) : (
        <button onClick={retry} className="campus-button campus-button--secondary campus-button--md">
          Tekrar dene
        </button>
      )}
    </div>
  );
}
