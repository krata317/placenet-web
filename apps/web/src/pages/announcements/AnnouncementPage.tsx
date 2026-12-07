import { useParams } from 'react-router-dom';
import { AnnouncementThread } from '@/components/announcements/AnnouncementThread';
import { useCurrentUser } from '@/hooks/useAuth';
import { LoadingState } from '@/components/ui/feedback';

/**
 * One page for all three portals. The conversation itself decides what the
 * viewer may do, so the only thing that changes here is where "back" goes.
 */
export const AnnouncementPage = () => {
  const { channelId } = useParams<{ channelId: string }>();
  const { user } = useCurrentUser();

  if (!channelId) return null;
  if (!user) return <LoadingState label="Loading" />;

  const back =
    user.role === 'INSTITUTE_ADMIN'
      ? { to: '/institute/requests', label: 'All requests' }
      : user.role === 'RECRUITER'
        ? { to: '/recruiter/requests', label: 'All requests' }
        : { to: '/student/requests', label: 'All requests' };

  return <AnnouncementThread channelId={channelId} backTo={back.to} backLabel={back.label} />;
};
