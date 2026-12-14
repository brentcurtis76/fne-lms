import React from 'react';
import MainLayout from '../../layout/MainLayout';
import { Button, EmptyState } from '../../ui/kit';

export default function VolverAlPanel({ title }: { title: string }) {
  return (
    <MainLayout currentPage="diseno-inicio" pageTitle="">
      <div className="mx-auto max-w-xl space-y-4 px-4 py-10 text-center" data-testid="diseno-volver">
        <EmptyState title={title} />
        <Button href="/dashboard" data-testid="diseno-ir-panel">Ir a Mi Panel</Button>
      </div>
    </MainLayout>
  );
}
