import type { ReactNode } from 'react';

type AuthLayoutProps = {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
};

export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <main className="bg-background flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="bg-primary text-primary-foreground mb-5 inline-flex h-11 w-11 items-center justify-center rounded-xl text-lg font-bold">
            O
          </div>

          <h1 className="text-foreground text-2xl font-semibold tracking-tight">{title}</h1>

          <p className="text-muted-foreground mt-2 text-sm">{description}</p>
        </div>

        <div className="border-border bg-surface rounded-2xl border p-6 shadow-sm sm:p-8">{children}</div>

        <div className="text-muted-foreground mt-6 text-center text-sm">{footer}</div>
      </div>
    </main>
  );
}
