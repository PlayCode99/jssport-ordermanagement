import { Link, usePage } from '@inertiajs/react';
import {
    ChartColumn,
    ClipboardCheck,
    Coins,
    Database,
    DraftingCompass,
    LayoutGrid,
    Printer,
    Scissors,
    Shirt,
    Sparkles,
    Stamp,
    Truck,
} from 'lucide-react';
import { useMemo } from 'react';
import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import {
    canAccessMenu,
    resolveLogoHref,
    USER_MENUS,
} from '@/lib/permissionHelpers';
import type { NavItem } from '@/types';
import { USER_ACCESS_ROLES } from '@/types/user-management';
import type { UserAccessRole } from '@/types/user-management';

function uniqueNavItemsByHref(items: NavItem[]): NavItem[] {
    const seen = new Set<string>();

    return items.filter((item) => {
        const key = `${item.title}::${item.href}`;

        if (seen.has(key)) {
            return false;
        }

        seen.add(key);

        return true;
    });
}

export function AppSidebar() {
    const page = usePage();
    const authUser = (
        page.props.auth as {
            user?: {
                access_role?: string;
                role?: string;
                station_department?: string;
            };
        }
    )?.user;

    const resolvedRole = useMemo<UserAccessRole>(() => {
        const accessRole = String(authUser?.access_role ?? '').trim();

        if (
            Object.values(USER_ACCESS_ROLES).includes(
                accessRole as UserAccessRole,
            )
        ) {
            return accessRole as UserAccessRole;
        }

        if (authUser?.role === 'admin') {
            return USER_ACCESS_ROLES.ADMIN_SYSTEM;
        }

        if (authUser?.role === 'production_manager') {
            return USER_ACCESS_ROLES.ADMIN_PRODUCTION;
        }

        if (authUser?.role === 'qc' || authUser?.station_department === 'qc') {
            return USER_ACCESS_ROLES.QC_STAFF;
        }

        if (authUser?.role === 'worker') {
            return authUser?.station_department === 'cutting'
                ? USER_ACCESS_ROLES.CUTTING_STAFF
                : authUser?.station_department === 'print'
                  ? USER_ACCESS_ROLES.PRINTING_STAFF
                  : authUser?.station_department === 'embroidery'
                    ? USER_ACCESS_ROLES.EMBROIDERY_STAFF
                    : authUser?.station_department === 'sewing'
                      ? USER_ACCESS_ROLES.SEWING_STAFF
                      : authUser?.station_department === 'screen' ||
                          authUser?.station_department === 'flex'
                        ? USER_ACCESS_ROLES.SCREEN_FLEX_STAFF
                        : USER_ACCESS_ROLES.DELIVERY_STAFF;
        }

        return USER_ACCESS_ROLES.COUNTER;
    }, [authUser?.access_role, authUser?.role, authUser?.station_department]);
    const mainUrl = page.props.currentTeam
        ? `/${page.props.currentTeam.slug}/counter`
        : '/counter';

    // The server shares the page each account lands on after signing in, so the
    // logo and that redirect can never point at different pages.
    const logoHref = resolveLogoHref({
        canOpenCounter: canAccessMenu(resolvedRole, USER_MENUS.COUNTER),
        counterUrl: mainUrl,
        landingPath: (page.props as { landingPath?: string | null })
            .landingPath,
    });

    const editRoomChildren = useMemo<NavItem[]>(() => {
        const rooms: NavItem[] = [];

        if (canAccessMenu(resolvedRole, USER_MENUS.PRINTING)) {
            rooms.push({
                title: 'ห้องพิมพ์',
                href: '/production/print-room',
                icon: Printer,
            });
        }

        if (canAccessMenu(resolvedRole, USER_MENUS.PRESSING)) {
            rooms.push({
                title: 'ห้องอัด',
                href: '/production/heat-press',
                icon: Stamp,
            });
        }

        if (canAccessMenu(resolvedRole, USER_MENUS.EMBROIDERY)) {
            rooms.push({
                title: 'ห้องปัก',
                href: '/production/embroidery',
                icon: Sparkles,
            });
        }

        if (canAccessMenu(resolvedRole, USER_MENUS.CUTTING)) {
            rooms.push({
                title: 'ห้องตัด',
                href: '/production/cutting',
                icon: Scissors,
            });
        }

        if (canAccessMenu(resolvedRole, USER_MENUS.SEWING)) {
            rooms.push({
                title: 'ห้องเย็บ',
                href: '/production/sewing',
                icon: Shirt,
            });
        }

        if (canAccessMenu(resolvedRole, USER_MENUS.SCREEN_FLEX)) {
            rooms.push({
                title: 'สกรีน , เฟล็กซ์',
                href: '/production/screen-flex',
                icon: Stamp,
            });
        }

        return uniqueNavItemsByHref(rooms);
    }, [resolvedRole]);

    const mainNavItems: NavItem[] = [];

    // Owner-only, matching the server-side guard on the route itself.
    if (resolvedRole === USER_ACCESS_ROLES.OWNER) {
        mainNavItems.push({
            title: 'แดชบอร์ด',
            href: '/owner-dashboard',
            icon: ChartColumn,
        });
    }

    if (canAccessMenu(resolvedRole, USER_MENUS.COUNTER)) {
        mainNavItems.push({
            title: 'เคาว์เตอร์',
            href: mainUrl,
            icon: LayoutGrid,
        });
    }

    if (editRoomChildren.length > 0) {
        mainNavItems.push({
            title: 'ห้อง Edit',
            href: '/production/kanban',
            icon: DraftingCompass,
            children: editRoomChildren,
        });
    }

    if (canAccessMenu(resolvedRole, USER_MENUS.QC)) {
        mainNavItems.push({
            title: 'ห้องตรวจสอบ',
            href: '/production/qc',
            icon: ClipboardCheck,
        });
    }

    // Payroll, so it is gated like the rate cards rather than like a room:
    // this screen decides what people are paid. The server checks the same
    // thing, because a hidden menu is not a lock.
    if (
        resolvedRole === USER_ACCESS_ROLES.OWNER ||
        resolvedRole === USER_ACCESS_ROLES.ADMIN_SYSTEM
    ) {
        mainNavItems.push({
            // A track of its own beside the rooms: a bill arrives when
            // ห้องตรวจสอบ passes it, and nothing here holds up จัดส่ง.
            title: 'คำนวนค่าแรง',
            href: '/production/wages',
            icon: Coins,
        });
        // Side by side, not nested: an item with children renders as an
        // expander and never navigates, which is exactly how พนักงานตัดเย็บ
        // ended up with no way in.
        mainNavItems.push({
            title: 'รายงานค่าแรง',
            href: '/reports/staff-wages',
            icon: ChartColumn,
        });
    }

    if (canAccessMenu(resolvedRole, USER_MENUS.DELIVERY)) {
        mainNavItems.push({
            title: 'จัดส่ง',
            href: '/production/shipping',
            icon: Truck,
        });
    }

    if (
        resolvedRole === USER_ACCESS_ROLES.OWNER ||
        resolvedRole === USER_ACCESS_ROLES.ADMIN_SYSTEM
    ) {
        // A shirt's lengths have nothing to do with a pair of trousers', so
        // the two open as their own lists rather than one page with a filter
        // at the top that has to be set every time.
        mainNavItems.push({
            title: 'เซทราคาใบงาน',
            href: '/settings/data/garments/types?category=SHIRT',
            icon: Coins,
            children: [
                {
                    title: 'เซทราคาใบงานเสื้อ',
                    href: '/settings/data/garments/types?category=SHIRT',
                },
                {
                    title: 'เซทราคาใบงานกางเกง',
                    href: '/settings/data/garments/types?category=PANTS',
                },
            ],
        });

        mainNavItems.push({
            title: 'จัดการข้อมูล',
            href: '/settings/data',
            icon: Database,
            children: [
                {
                    title: 'ข้อมูลสาขา',
                    href: '/settings/data/branches',
                },
                {
                    title: 'กำลังผลิตต่อวัน',
                    href: '/settings/data/production-capacity',
                },
                {
                    title: 'ประเภทงาน',
                    href: '/settings/data/job-types',
                },
                {
                    title: 'ชื่อหน่วยงาน, ชื่องาน',
                    href: '/settings/data/job-names',
                },
                {
                    // Who to pay, and what the floor calls their job. Apart
                    // from จัดการผู้ใช้งาน below: a sewing hand is paid by
                    // the piece and most of them never sign in.
                    //
                    // Two entries side by side, not one with the other
                    // nested under it: an item that has children renders as
                    // an expander and never navigates, so nesting ตำแหน่ง
                    // here left the staff page with no way in at all.
                    title: 'พนักงานตัดเย็บ',
                    href: '/settings/data/sewing-staff',
                },
                {
                    title: 'ตำแหน่งพนักงานตัดเย็บ',
                    href: '/settings/data/sewing-positions',
                },
                {
                    title: 'ไซซ์เด็ก',
                    href: '/settings/data/size-kids',
                },
                {
                    title: 'ไซซ์ประถม - มัธยมต้น',
                    href: '/settings/data/size-junior',
                },
                {
                    title: 'ไซซ์ผู้ใหญ่',
                    href: '/settings/data/size-adults',
                },
                {
                    title: 'ข้อมูลลูกค้า',
                    href: '/settings/data/customers',
                    children: [
                        {
                            title: 'ข้อมูลติดต่อ',
                            href: '/settings/data/customers/contacts',
                        },
                    ],
                },
                {
                    title: 'จัดการผู้ใช้งาน',
                    href: '/settings/users',
                },
            ],
        });
    }

    return (
        <Sidebar collapsible="icon" variant="inset" className="!bg-[#111318]">
            <SidebarHeader className="px-1.5 pt-1.5">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            asChild
                            className="h-auto w-full justify-start p-0 group-data-[collapsible=icon]:!size-12 group-data-[collapsible=icon]:!p-0 hover:bg-transparent data-[active=true]:bg-transparent"
                        >
                            <Link
                                href={logoHref}
                                prefetch
                                className="block w-full group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:justify-center"
                            >
                                <img
                                    src="/images/logo/logo.png"
                                    alt="JS Sport Order"
                                    className="h-[90px] w-full rounded-lg object-contain group-data-[collapsible=icon]:h-[110px] group-data-[collapsible=icon]:w-[110px]"
                                />
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <NavMain items={mainNavItems} />
            </SidebarContent>

            <SidebarFooter>
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
