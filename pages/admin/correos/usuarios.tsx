import React from 'react';
import type { GetServerSideProps } from 'next';
import { AdminShell } from '../../../lib/correos-host/shell';
import { PageHeader } from '../../../components/ui/kit';
import { CorreosNav } from '../../../components/correos/CorreosNav';
import { AddressText } from '../../../components/correos/AddressText';
import { PickPeople, type PickColumn } from '../../../components/correos/PickPeople';
import {
  FROM_RECORD_HELP,
  columnText,
  rowName,
  screenReason,
  type PeopleScreenReason,
  type PeopleScreenWords,
} from '../../../lib/correos/people-screen';
import { correosAdminPage } from '../../../lib/correos-host/page-guard';
import { PEOPLE } from '../../../lib/correos-host/people';

/**
 * Bring in the users of the platform (release 7: the kit's screen). Who is offered, the filters, the check at the
 * moment of adding, the source name and every word that is the host's come from the host's ONE people file,
 * `lib/correos-host/people.ts` (contract: `lib/correos/people-screen.ts`). Its words reach this page as props: the
 * host file is read only on the server and never enters the browser bundle. Admins only. The people source's reason
 * settings reach the screen too (`screenReason`): it offers only the bases the route accepts, and asks for the
 * notice version only when the route takes it from the request.
 */

type Props = { screen: PeopleScreenWords; idsField: string; reason: PeopleScreenReason };

export const getServerSideProps: GetServerSideProps<Props> = (context) =>
  correosAdminPage<Props>(context, {
    screen: PEOPLE.screen,
    idsField: PEOPLE.source.idsField,
    reason: screenReason(PEOPLE.source.reason),
  });

type Row = { id: string } & Record<string, unknown>;

export default function CorreosUsuarios({ screen, idsField, reason }: Props) {
  const columns: PickColumn<Row>[] = screen.columns.map((column) => ({
    header: column.header,
    primary: column.primary,
    cell: (row) => {
      const text = columnText(row, column);
      if (column.address) return <AddressText address={text} />;
      return column.primary ? <span className="font-semibold">{text}</span> : text;
    },
  }));
  return (
    <AdminShell
      currentPage="admin"
      pageTitle={screen.pageTitle}
      breadcrumbs={[{ label: 'Administración' }, { label: 'Correos' }, { label: screen.title }]}
    >
      <div data-testid="correos-usuarios" className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <PageHeader eyebrow="Correos" title={screen.title} description={screen.description} />
        <CorreosNav current="usuarios" />
        <PickPeople<Row>
          api="/api/admin/correos/usuarios"
          idsField={idsField}
          testPrefix="correos-usuarios"
          noun={screen.noun}
          searchLabel={screen.searchLabel}
          emptyTitle="Nadie coincide"
          emptyDescription={screen.emptyDescription}
          hiddenReason={screen.hiddenReason}
          rowLabel={(row) => rowName(row, screen.columns)}
          columns={columns}
          allowed={reason.allowed ?? undefined}
          versionFromForm={reason.versionFromForm}
          basisHelp={reason.versionFromForm ? undefined : FROM_RECORD_HELP}
        />
      </div>
    </AdminShell>
  );
}
