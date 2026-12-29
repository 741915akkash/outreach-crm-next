import { Suspense } from 'react';

import { AuthLayout } from '@/components/auth/auth-layout';
import { InvitationLanding } from '@/components/auth/invitation-landing';

type InvitationPageProps = {
  params: Promise<{
    token: string;
  }>;
};

async function InvitationContent({ params }: InvitationPageProps) {
  const { token } = await params;

  return <InvitationLanding token={token} />;
}

export default function InvitationPage({ params }: InvitationPageProps) {
  return (
    <AuthLayout
      title="Workspace invitation"
      description="You've received an invitation to join a workspace."
      footer={<>Powered by Outreach CRM</>}
    >
      <Suspense fallback={<div className="text-muted-foreground py-8 text-center text-sm">Loading invitation...</div>}>
        <InvitationContent params={params} />
      </Suspense>
    </AuthLayout>
  );
}
