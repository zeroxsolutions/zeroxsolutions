import { act, renderHook, waitFor } from '@testing-library/react';
import { useRealtimeRoom } from './use-realtime-room.js';

describe('useRealtimeRoom', () => {
  it('starts connecting and asks the caller for the url exactly once', async () => {
    let calls = 0;
    const resolveUrl = async (): Promise<string> => {
      calls += 1;
      return 'wss://room/ws?token=t';
    };

    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl }));

    expect(result.current.status).toBe('connecting');
    await waitFor(() => expect(calls).toBe(1));
  });

  it('reports an error status when the url cannot be resolved', async () => {
    const { result } = renderHook(() =>
      useRealtimeRoom({
        resolveUrl: async () => {
          throw new Error('no ticket');
        },
      }),
    );

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('generic');
  });

  it('leaves on demand', async () => {
    const { result } = renderHook(() => useRealtimeRoom({ resolveUrl: async () => 'wss://room/ws' }));

    act(() => result.current.leave());

    await waitFor(() => expect(result.current.status).toBe('left'));
  });
});
