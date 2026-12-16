import { ClipboardList, MessageSquare, Search, UserRound } from 'lucide-react-native';
import { useUnread } from '@/lib/hooks';
import { RoleTabs } from '@/ui/tabs';

export default function TalentTabs() {
  const unread = useUnread();
  return <RoleTabs tabs={[
    { name: 'castings', title: 'Castings', icon: Search },
    { name: 'applied', title: 'Applied', icon: ClipboardList },
    { name: 'inbox', title: 'Inbox', icon: MessageSquare, badge: unread },
    { name: 'profile', title: 'Profile', icon: UserRound },
  ]} />;
}
