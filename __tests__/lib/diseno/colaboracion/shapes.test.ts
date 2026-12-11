// @vitest-environment node
/**
 * Diseño 2027, release 3: the shapes of the collaborator and comment functions' answers keep the function's own
 * keys, only the known ones (never an email), and drop rows whose ids are not ids. Invented ids only.
 */
import { describe, expect, it } from 'vitest';
import {
  shapeAddAnswer,
  shapeCollaboratorCandidates,
  shapeCommentCounts,
  shapeCommentThread,
  shapeDeleteAnswer,
  shapeDisenoPeople,
  shapeEditAnswer,
  shapeRemoveAnswer,
  shapeResolveAnswer,
  shapeWriteAnswer,
} from '../../../../lib/diseno/colaboracion/shapes';

const D = '0d0d0d0d-0000-4000-8000-000000000001';
const X = '0c0c0c0c-0000-4000-8000-000000000002';
const Y = '0c0c0c0c-0000-4000-8000-000000000003';
const C = '0b0b0b0b-0000-4000-8000-000000000001';
const PR = '0e0e0e0e-0000-4000-8000-000000000001';

describe('shapeDisenoPeople', () => {
  const raw = {
    diseno_id: D.toUpperCase(),
    subject_kind: 'course',
    subject_label: '5° A',
    a_cargo: { person_id: X, name: 'Marta Ríos', role: 'docente', email: 'marta@aromos.example' },
    contraparte: null,
    collaborators: [
      { person_id: Y, name: 'Irene Soto', role: 'rector', added_at: '2027-03-02T12:00:00+00:00', email: 'x@y.example' },
      { person_id: 'y', name: 'Nadie' },
    ],
    can_manage: true,
    can_leave: 'yes',
    school_name: 'Colegio Los Aromos',
  };

  it('keeps the known keys only, lower-cases ids, drops bad rows; an unknown role is null', () => {
    expect(shapeDisenoPeople(raw)).toEqual({
      diseno_id: D,
      subject_kind: 'course',
      subject_label: '5° A',
      a_cargo: { person_id: X, name: 'Marta Ríos', role: 'docente' },
      contraparte: null,
      collaborators: [{ person_id: Y, name: 'Irene Soto', role: null, added_at: '2027-03-02T12:00:00+00:00' }],
      can_manage: true,
      can_leave: false,
    });
    expect(JSON.stringify(shapeDisenoPeople(raw))).not.toContain('@');
  });

  it('refuses an answer without a diseño id, a kind or a list', () => {
    expect(shapeDisenoPeople({ ...raw, diseno_id: 'x' })).toBeNull();
    expect(shapeDisenoPeople({ ...raw, subject_kind: 'school' })).toBeNull();
    expect(shapeDisenoPeople({ ...raw, collaborators: null })).toBeNull();
    expect(shapeDisenoPeople([])).toBeNull();
    expect(shapeDisenoPeople(null)).toBeNull();
  });
});

describe('shapeCollaboratorCandidates', () => {
  it('keeps the database order and the group; drops an email, a row without a group or id', () => {
    expect(
      shapeCollaboratorCandidates([
        { person_id: X, name: 'Irene Soto', role: 'docente', group: 'comunidad', email: 'irene@aromos.example' },
        { person_id: Y, name: '', role: null, group: 'colegio' },
        { person_id: Y, name: 'Sin grupo', role: 'docente', group: 'red' },
        { person_id: 'x', name: 'A', role: 'docente', group: 'colegio' },
      ])
    ).toEqual({
      candidates: [
        { person_id: X, name: 'Irene Soto', role: 'docente', group: 'comunidad' },
        { person_id: Y, name: 'Sin nombre', role: null, group: 'colegio' },
      ],
    });
    expect(shapeCollaboratorCandidates({ candidates: [] })).toBeNull();
  });
});

describe('the acts’ answers', () => {
  it('add', () => {
    expect(shapeAddAnswer({ diseno_id: D, added: [X, 'x'], skipped: [Y.toUpperCase()] })).toEqual({
      diseno_id: D,
      added: [X],
      skipped: [Y],
    });
    expect(shapeAddAnswer({ diseno_id: D, added: [X] })).toBeNull();
    expect(shapeAddAnswer(null)).toBeNull();
  });

  it('remove', () => {
    expect(shapeRemoveAnswer({ diseno_id: D, person_id: X, removal: 'left' })).toEqual({ diseno_id: D, person_id: X, removal: 'left' });
    expect(shapeRemoveAnswer({ diseno_id: D, person_id: X, removal: 'gone' })).toBeNull();
  });

  it('write, edit, delete, resolve', () => {
    expect(shapeWriteAnswer(C.toUpperCase())).toEqual({ comment_id: C });
    expect(shapeWriteAnswer({ comment_id: C })).toBeNull();
    expect(shapeEditAnswer({ comment_id: C, edited_at: null })).toEqual({ comment_id: C, edited_at: null });
    expect(shapeDeleteAnswer({ comment_id: C, deleted_at: '2027-03-11T12:00:00+00:00' })).toEqual({
      comment_id: C,
      deleted_at: '2027-03-11T12:00:00+00:00',
    });
    expect(shapeDeleteAnswer({ comment_id: C, deleted_at: null })).toBeNull();
    expect(shapeResolveAnswer({ comment_id: C, resolved_at: '2027-03-10T12:00:00+00:00', resolved_by_name: 'Marta Ríos' })).toEqual({
      comment_id: C,
      resolved_at: '2027-03-10T12:00:00+00:00',
      resolved_by_name: 'Marta Ríos',
    });
    expect(shapeResolveAnswer({ comment_id: C })).toBeNull();
  });
});

describe('shapeCommentThread', () => {
  const comment = {
    comment_id: C,
    author_name: 'Irene Soto',
    mine: false,
    body: 'Texto',
    deleted: false,
    part: 'hito',
    part_key: X,
    reply_to: null,
    created_at: '2027-03-02T12:00:00+00:00',
    edited_at: null,
    resolved_at: null,
    resolved_by_name: null,
    author_id: Y,
  };

  it('keeps the known keys; a deleted comment has no text even if one came', () => {
    const thread = shapeCommentThread({
      diseno_id: D,
      promesa_id: PR,
      can_write: true,
      can_resolve: false,
      comments: [comment, { ...comment, comment_id: Y, deleted: true, body: 'viejo', part: 'otra' }, { comment_id: 'z' }],
    });
    expect(thread?.comments).toHaveLength(2);
    expect(Object.keys(thread!.comments[0]).sort()).toEqual(
      ['author_name', 'body', 'comment_id', 'created_at', 'deleted', 'edited_at', 'mine', 'part', 'part_key', 'reply_to', 'resolved_at', 'resolved_by_name'].sort()
    );
    expect(thread?.comments[1]).toMatchObject({ comment_id: Y, deleted: true, body: null, part: null });
    expect(thread).toMatchObject({ diseno_id: D, promesa_id: PR, can_write: true, can_resolve: false });
  });

  it('the course thread has promesa_id null; a malformed promesa id is not the function’s form', () => {
    expect(shapeCommentThread({ diseno_id: D, promesa_id: null, comments: [] })?.promesa_id).toBeNull();
    expect(shapeCommentThread({ diseno_id: D, promesa_id: 'x', comments: [] })).toBeNull();
    expect(shapeCommentThread({ diseno_id: D, promesa_id: null })).toBeNull();
  });
});

describe('shapeCommentCounts', () => {
  it('keeps counts that are counts', () => {
    expect(
      shapeCommentCounts({ diseno_id: D, curso: 2, promesas: [{ promesa_id: PR, open: 1 }, { promesa_id: PR, open: -1 }, { promesa_id: 'x', open: 0 }] })
    ).toEqual({ diseno_id: D, curso: 2, promesas: [{ promesa_id: PR, open: 1 }] });
    expect(shapeCommentCounts({ diseno_id: D, curso: null, promesas: [] })).toEqual({ diseno_id: D, curso: null, promesas: [] });
    expect(shapeCommentCounts({ diseno_id: D, curso: 1 })).toBeNull();
  });
});
