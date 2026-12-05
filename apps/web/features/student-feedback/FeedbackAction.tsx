"use client";
import { createContext, useContext, type ReactNode } from 'react';

export const FeedbackActionContext = createContext<ReactNode>(null);
export function FeedbackAction() { return useContext(FeedbackActionContext); }
