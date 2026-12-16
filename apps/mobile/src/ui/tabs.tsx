import type { LucideIcon } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import { colors, fonts } from './theme';

export interface TabDef { name: string; title: string; icon: LucideIcon; badge?: number }

/** Bottom tabs shared by the three role groups. */
export function RoleTabs({ tabs }: { tabs: TabDef[] }) {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: colors.primary,
      tabBarInactiveTintColor: colors.muted,
      tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 84, paddingTop: 6 },
      tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11 },
      sceneStyle: { backgroundColor: colors.paper },
    }}>
      {tabs.map(({ name, title, icon: I, badge }) => (
        <Tabs.Screen key={name} name={name} options={{
          title,
          tabBarBadge: badge ? badge : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.primary, fontFamily: fonts.bodySemi, fontSize: 10 },
          tabBarIcon: ({ color, focused }) => <I size={24} color={color} strokeWidth={focused ? 2.25 : 1.75} />,
        }} />
      ))}
    </Tabs>
  );
}
