/**
 * The frames Correos' screens are drawn in, taken from GENERA (release 5, the kit's boundary). The thin layer
 * imports its frames from here only, so another app replaces this ONE file with its own.
 *
 *   - `AdminShell`: the frame of the admin screens (`pages/admin/correos/**`, `components/correos/CampaignFrame`):
 *     GENERA's `MainLayout`, with its props (`currentPage`, `pageTitle`, `breadcrumbs`, …).
 *   - `PublicShell`: the frame of the three public newsletter pages (`pages/boletin/*`): GENERA's public website
 *     layout with the page's hero (`components/boletin/BoletinShell`).
 */
export { default as AdminShell } from '../../components/layout/MainLayout';
export { BoletinShell as PublicShell } from '../../components/boletin/BoletinShell';
