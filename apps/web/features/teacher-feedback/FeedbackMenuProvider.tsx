"use client";
import { createContext, useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { feedbackApi, feedbackKeys } from '@/lib/feedback/api';
import type { ProfileMenuExtension } from '@/components/ContinuumHeader';

const MenuContext = createContext<ProfileMenuExtension | undefined>(undefined);
export function useFeedbackMenu() { return useContext(MenuContext); }
export default function FeedbackMenuProvider({ children }: { children: ReactNode }) {
  const count = useQuery({ queryKey: feedbackKeys.unread, queryFn: feedbackApi.count, refetchInterval: 5000, refetchOnWindowFocus: 'always' });
  return <MenuContext.Provider value={{ label: 'Обращения', href: '/teacher/feedback', unreadCount: count.data?.count ?? 0 }}>
    {children}
  </MenuContext.Provider>;
}
