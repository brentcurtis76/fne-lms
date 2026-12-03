/**
 * Upload a picture for a campaign into release 1's public picture store (`email-campaign-images`).
 *
 *   POST  multipart, one field `file`: PNG, JPEG, GIF or WEBP judged by the file's own bytes (never by its name
 *         or the type the browser claims), at most 2 MB. Stored under a random name. 201 { url } (the public
 *         address to put in a picture block; the description for screen readers stays a field of the block).
 *         Refused: 413 too large; 422 not one of those pictures, or no file; 409 the campaign has started; 404.
 *
 * Admins only (401 visitor, 403 non-admin, 405 other methods): the check runs before the body is read.
 */
import { randomUUID } from 'crypto';
import { fromBuffer } from 'file-type';
import { getCampaign, CAMPAIGN_MESSAGES } from '../../../../../../lib/correos/campaigns';
import { GENERIC_FAILURE } from '../../../../../../lib/correos/messages';
import { correosAdminRoute, sendFailure } from '../../../../../../lib/correos-host/admin-route';
import { parseSingleUpload } from '../../../../../../lib/pasantias/panel/documents';

export const config = { api: { bodyParser: false } };

export const CAMPAIGN_IMAGES_BUCKET = 'email-campaign-images';
export const CAMPAIGN_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

const BAD_IMAGE = 'Sube una imagen PNG, JPG, GIF o WEBP de hasta 2 MB.';

export default correosAdminRoute('campanas/[id]/imagen', {
  async POST(req, res, { db }) {
    const found = await getCampaign(db, req.query.id);
    if (found.ok === false) return sendFailure(res, found);
    if (!found.campaign.editable) return res.status(409).json({ error: CAMPAIGN_MESSAGES.notEditable });

    const upload = await parseSingleUpload(req, CAMPAIGN_IMAGE_MAX_BYTES);
    if (upload.ok === false) return res.status(upload.reason === 'too_large' ? 413 : 422).json({ error: BAD_IMAGE });
    const detected = await fromBuffer(upload.buffer);
    const extension = detected ? IMAGE_TYPES[detected.mime] : undefined;
    if (!detected || !extension) return res.status(422).json({ error: BAD_IMAGE });

    const path = `campanas/${found.campaign.id}/${randomUUID()}.${extension}`;
    const store = db.storage.from(CAMPAIGN_IMAGES_BUCKET);
    const { error } = await store.upload(path, upload.buffer, { contentType: detected.mime, upsert: false });
    if (error) return res.status(500).json({ error: GENERIC_FAILURE });
    const { data } = store.getPublicUrl(path);
    return res.status(201).json({ url: data.publicUrl });
  },
});
