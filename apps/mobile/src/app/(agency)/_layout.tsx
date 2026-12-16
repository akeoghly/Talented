import { Clapperboard, Compass, MessageSquare, Sun, Users } from 'lucide-react-native';
import { useUnread } from '@/lib/hooks';
import { RoleTabs } from '@/ui/tabs';

export default function AgencyTabs() {
  const unread = useUnread();
  return <RoleTabs tabs={[
    { name: 'today', title: 'Today', icon: Sun },
    { name: 'agency-castings', title: 'Castings', icon: Clapperboard },
    { name: 'roster', title: 'Roster', icon: Users },
    { name: 'agency-inbox', title: 'Inbox', icon: MessageSquare, badge: unread },
    { name: 'scout', title: 'Scout', icon: Compass },
  ]} />;
}
