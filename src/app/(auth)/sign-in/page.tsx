import { Suspense } from 'react';
import Link from 'next/link';

import { AuthLayout } from '@/components/auth/auth-layout';
import { SignInForm } from '@/components/auth/sign-in-form';

export default function SignInPage() {
  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to your Outreach CRM workspace."
      footer={
        <>
          Don't have an account?{' '}
          <Link href="/sign-up" className="text-primary hover:text-primary-hover font-medium">
            Create an account
          </Link>
        </>
      }
    >
      <Suspense fallback={<div className="text-muted-foreground text-center text-sm">Loading...</div>}>
        <SignInForm />
      </Suspense>
    </AuthLayout>
  );
}
