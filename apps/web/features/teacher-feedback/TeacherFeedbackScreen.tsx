"use client";
import { useWriteAction } from '@/lib/api/write-owner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FeedbackChange } from '@continuum/shared';
import { feedbackApi, feedbackKeys } from '@/lib/feedback/api';
import FeedbackInbox, { FeedbackImage } from './FeedbackInbox';

function Attachment({ id }: { id: string }) {
  const query = useQuery({ queryKey: feedbackKeys.image(id), queryFn: () => feedbackApi.image(id), staleTime: Infinity });
  if (query.isError) return <p role="alert">Не удалось загрузить снимок. <button onClick={() => void query.refetch()}>Повторить</button></p>;
  return <FeedbackImage image={query.data?.image ?? null} />;
}

export default function TeacherFeedbackScreen() {
  const changeRequest = useWriteAction(feedbackApi.change);
  const client = useQueryClient();
  const list = useQuery({ queryKey: feedbackKeys.inbox, queryFn: feedbackApi.list, refetchInterval: 5000, refetchOnWindowFocus: 'always' });
  const mutation = useMutation({
    mutationFn: ({ id, change }: { id: string; change: FeedbackChange }) => changeRequest(id, change),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: feedbackKeys.inbox }),
      client.invalidateQueries({ queryKey: feedbackKeys.unread }),
    ]),
  });
  return <FeedbackInbox reports={list.data ?? []} loaded={!list.isPending}
    error={list.isError ? 'Не удалось загрузить обращения.' : mutation.isError ? 'Не удалось сохранить изменение. Повторите действие.' : ''}
    change={(id, change) => mutation.mutate({ id, change })} attachment={report => <Attachment id={report.id} />} />;
}
