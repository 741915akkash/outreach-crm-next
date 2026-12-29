import { Suspense } from 'react';
import Link from 'next/link';

import { AuthLayout } from '@/components/auth/auth-layout';
import { SignUpForm } from '@/components/auth/sign-up-form';

export default function SignUpPage() {
  return (
    <AuthLayout
      title="Create your account"
      description="Get started with Outreach CRM."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/sign-in" className="text-primary hover:text-primary-hover font-medium">
            Sign in
          </Link>
        </>
      }
    >
      <Suspense fallback={<div className="text-muted-foreground text-center text-sm">Loading...</div>}>
        <SignUpForm />
      </Suspense>
    </AuthLayout>
  );
}
