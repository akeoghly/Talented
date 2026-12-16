import { Clapperboard, MessageSquare, Building2 } from 'lucide-react-native';
import { useUnread } from '@/lib/hooks';
import { RoleTabs } from '@/ui/tabs';

export default function CompanyTabs() {
  const unread = useUnread();
  return <RoleTabs tabs={[
    { name: 'company-castings', title: 'Castings', icon: Clapperboard },
    { name: 'company-inbox', title: 'Inbox', icon: MessageSquare, badge: unread },
    { name: 'account', title: 'Account', icon: Building2 },
  ]} />;
}
