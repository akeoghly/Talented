import { H1, Screen } from '@/ui/kit';
import { OrgCastingList } from '@/ui/org';

export default function CompanyCastings() {
  return <Screen scroll={false}><OrgCastingList header={<H1>Your castings</H1>} /></Screen>;
}
