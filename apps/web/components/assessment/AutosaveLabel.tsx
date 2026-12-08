"use client";

import { useEffect, useState, type ReactNode } from 'react';

function PendingSaveLabel() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 500);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? 'Сохраняем…' : null;
}

export default function AutosaveLabel({ saving, dirty, children = 'Сохранено' }: {
  saving: boolean;
  dirty: boolean;
  children?: ReactNode;
}) {
  if (saving) return <PendingSaveLabel />;
  return dirty ? null : children;
}
