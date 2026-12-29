import { api } from "../api/client";
import { sendMedia } from "../messages/outbox";
import { useEffect, useState } from "react";
import { enqueue, ownerKey, flushFiles, syncItem } from "../device/syncQueue";
const chunkSize = 1024 * 1024;
export async function request(
  path,
  method = "GET",
  body = undefined,
  key = "",
  owner = "",
) {
  /** @type {Record<string,string>} */
  const headers = {};
  if (key) headers["Idempotency-Key"] = key;
  if (owner) headers["X-Upload-Owner"] = owner;
  if (body !== undefined)
    headers["Content-Type"] =
      body instanceof Blob ? "application/octet-stream" : "application/json";
  const response = await fetch("/api/v1/core/" + path, {
    method,
    cache: "no-store",
    headers,
    body:
      body === undefined || body instanceof Blob ? body : JSON.stringify(body),
  });
  if (!response.ok)
    throw Object.assign(Error("Upload request failed"), {
      status: response.status,
    });
  return response.json();
}
export async function sendFile(item) {
  if (item.site) {
    // An entry of Site work: its photos first, then the entry, with the keys of
    // the first try, so that a second try makes nothing twice.
    // A photo with a `row` belongs to that row of the entry.
    const { key, owner, site: { path, method, body: entry, photos = [], madeAt, direct } } = item,
      body = entry.rows ? { ...entry, rows: entry.rows.map((r) => ({ ...r })) } : entry,
      photoIds = [...(body.photoIds ?? [])];
    for (const [i, { row, ...photo }] of photos.entries()) {
      const { id } = await sendFile({ ...photo, owner, key: key + "-photo-" + i });
      if (row === undefined) photoIds.push(id);
      else body.rows[row].photoIds = [...(body.rows[row].photoIds ?? []), id];
    }
    return api(path, {
      method, key, owner,
      body: { ...body, offline: { madeAt, ...(direct && { direct }) }, ...(photoIds.length && { photoIds }) },
    });
  }
  if(item.jms){
    const {path,method,body,photos,ask}=item.jms;
    const fileIds=[];
    for (const [i,p] of photos.entries()) fileIds.push((await sendFile({...p,key:item.key+"-photo-"+i,owner:item.owner})).id);
    const m=method?await api(path,{method,body:{...body,fileIds},key:item.key,owner:item.owner}):body;
    if (!ask) return m;
    // A measurement asks for its signature, another paper names its own path.
    const next=ask===true?"ctr/measurements/"+m.id+"/send-for-signature":ask+"/"+m.id+"/send";
    try {
      return await api(next,{method:"POST",body:{},key:item.key+"-send",owner:item.owner});
    } catch(error) {
      if (method && error.status === 422) return m;
      throw error;
    }
  }
  if (item.language) return api("iam/me/language", {
    method:"PUT", body:{ language:item.language }, owner:item.owner, key:item.key,
  });
  if(item.registration){
    const {path,body,method,uploads}=item.registration;
    for(const [name,photo] of Object.entries(uploads)){
      const file=await sendFile({...photo,owner:item.owner,key:item.key+"-"+name});
      body.fields.documents[name]={...body.fields.documents[name],fileId:file.id};
    }
    return api(path,{body,method,key:item.key,owner:item.owner});
  }
  if (item.weekly) return api("plan/weekly/record",{method:"POST",body:item.weekly,owner:item.owner,key:item.key});
  if (item.milestone) {
    const {id,body}=item.milestone;
    return api("proj/milestones/"+id,{method:"PATCH",body,owner:item.owner,key:item.key});
  }
  if (item.visit) {
    const { path, method, body } = item.visit,
      { key, owner, file, facts } = item;
    const attached = file
      ? { fileId: (await sendFile({ file, facts, key, owner })).id }
      : {};
    return api(path, { method, key, owner, body: { ...body, ...attached } });
  }
  if (item.stock) {
    const { owner, key, stock: { path, body, photos } } = item;
    const attached = [];
    for (const { purpose, ...photo } of photos) {
      const file = await sendFile({ ...photo, owner });
      attached.push({ purpose, fileId: file.id });
    }
    return api(path, {
      method: ["inv/issues", "shut/moves"].includes(path) ? "POST" : "PUT",
      owner, key, body: { ...body, photos: attached },
    });
  }
  if (item.grn) {
    // The receipt, its photos, then the posting. What the server refuses to
    // post stays there as a draft with the reason.
    const { key, owner, grn: { body, photos, post, projectId } } = item;
    const made = await api("inv/grns", { method: "POST", key, owner, body });
    for (const [purpose, { file, facts }] of Object.entries(photos)) {
      const step = key + "-" + purpose,
        { id } = await sendFile({ file, facts: { ...facts, projectId, purpose }, key: step, owner });
      await api("inv/grns/" + made.id + "/files", { method: "POST", key: step, owner, body: { purpose, fileId: id } });
    }
    if (!post) return made;
    try {
      return await api("inv/grns/" + made.id + "/post", { method: "POST", key: key + "-post", owner, body: {} });
    } catch (e) {
      if (e.status && e.status < 500 && e.status !== 401) return { ...made, refused: e.message };
      throw e;
    }
  }
  if (item.rmc) {
    const {key,owner,rmc:{path,method,body,photos}}=item;
    const values={...body};
    for(const [name,attachment] of Object.entries(photos)){
      const file=await sendFile({...attachment,key:key+"-"+name,owner});
      values[name]=file.id;
    }
    return api(path,{method,key,owner,body:values});
  }
  if (item.master) {
    const {
      key,
      owner,
      master: { body, series, docs, photo },
    } = item;
    const papers = [];
    for (const { attachment, ...paper } of docs) {
      const file = await sendFile({
        ...attachment,
        owner,
        key: key + "-" + paper.type,
      });
      papers.push({ ...paper, fileId: file.id });
    }
    const photoId = photo
      ? (await sendFile({ ...photo, owner, key: key + "-photo" })).id
      : undefined;
    const save = (assetCode) =>
      api("plant/equipment", {
        method: "POST",
        key,
        owner,
        body: { ...body, assetCode, photoId, papers },
      });
    try {
      return await save(body.assetCode);
    } catch (e) {
      if (e.status !== 409 || !(e.apiMessage ?? e.message).includes("asset code")) throw e;
      const next = await api("core/numbering/preview", {
        project: body.projectId,
        query: { series },
      });
      return save(next.next);
    }
  }
  if (item.paper) {
    const { file, facts, owner, key, paper } = item;
    const upload = await sendFile({ file, facts, owner, key });
    const extraFileIds = [];
    for (const [i, page] of (item.extraPages || []).entries())
      extraFileIds.push(
        (await sendFile({ ...page, key: key + "-" + i, owner })).id,
      );
    return api(
      "plant/equipment/" + encodeURIComponent(paper.id) + "/documents",
      {
        method: "POST",
        body: { ...paper.body, extraFileIds, fileId: upload.id },
        key,
        owner,
      },
    );
  }
  if (item.plant) {
    const { kind, body, photos = {} } = item.plant;
    const { key, owner } = item;
    const draft = await api("plant/entries/" + kind, {
      body,
      method: body.id ? "PUT" : "POST",
      key,
      owner,
    });
    for (const [position, { file, facts }] of Object.entries(photos)) {
      const photoKey = key + "-" + position;
      const f = await sendFile({ file, facts, owner, key: photoKey });
      const path =
        kind === "logs"
          ? "plant/logs/" + draft.id + "/files"
          : "plant/fuel/dips/" + draft.id + "/file";
      await api(path, {
        body: { projectId: body.projectId, position, fileId: f.id },
        method: "POST",
        key: photoKey,
        owner,
      });
    }
    return draft;
  }
  if (item.dayClose) {
    const response = await fetch("/api/v1/ui/agentic/day-close", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": item.key,
        "X-Upload-Owner": item.owner,
      },
      body: JSON.stringify(item.dayClose),
    });
    if (!response.ok)
      throw Object.assign(Error("Day close failed"), {
        status: response.status,
      });
    return (await response.json()).data;
  }
  const { file, facts, kind, caption, key, owner, punch, validTo } = item;
  if (punch) {
    const selfie = file ? await sendFile({ file, facts, key, owner }) : null;
    const response = await fetch("/api/v1/hr/punch", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
        "X-Upload-Owner": owner,
      },
      body: JSON.stringify({ ...punch, selfieId: selfie?.id }),
    });
    if (!response.ok)
      throw Object.assign(Error("Punch failed"), { status: response.status });
    return (await response.json()).data;
  }
  const { data: session } = await request(
    "files/uploads",
    "POST",
    { ...facts, name: file.name, mime: file.type, size: file.size },
    key,
    owner,
  );
  const path = "files/uploads/" + session.id;
  for (let offset = session.offset; offset < file.size;) {
    const { data } = await request(
      path + "?offset=" + offset,
      "PUT",
      file.slice(offset, offset + chunkSize),
      key,
      owner,
    );
    if (data.offset <= offset) throw Error("Upload stalled");
    offset = data.offset;
  }
  const { data } = await request(path + "/complete", "POST", {}, key, owner);
  if (kind === "CHAT")
    return sendMedia(facts.projectId, { fileId: data.id }, key, owner);
  if (!facts.entityType) return data;
  return (
    await request(
      "record-files",
      "POST",
      {
        entityType: facts.entityType,
        entityId: facts.entityId,
        fileId: data.id,
        kind,
        caption,
        validTo,
        bankLast4: item.bankLast4,
      },
      key,
      owner,
    )
  ).data;
}
export async function uploadFile(
  actor,
  attachment,
  kind = "PROOF",
  caption = "",
  key = crypto.randomUUID(),
) {
  const deviceKey = "cls:proof-device";
  const device_id = localStorage.getItem(deviceKey) || crypto.randomUUID();
  localStorage.setItem(deviceKey, device_id);
  const item = {
    key,
    owner: ownerKey(actor),
    file: attachment.file,
    validTo: attachment.validTo,
    bankLast4: attachment.bankLast4,
    facts: { ...attachment.facts, device_id },
    kind,
    caption,
  };
  await enqueue(item);
  return syncItem(item, sendFile);
}
export function useFileSync(actor) {
  useEffect(() => {
    if (!actor?.flags?.some(key=>key==="ff.core.files" || key==="ff.core.words1")) return;
    const flush = () => flushFiles(actor, sendFile).catch(() => {});
    flush();
    const timer = window.setInterval(flush, 60000);
    window.addEventListener("online", flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", flush);
    };
  }, [actor]);
}
export function useFiles(path) {
  const [state, set] = useState(null),
    [attempt, refresh] = useState(0);
  const reload = () => refresh((n) => n + 1);
  useEffect(() => {
    let active = true;
    if (path && navigator.onLine)
      request(path)
        .then((result) => {
          if (active) set({ ...result, path });
        })
        .catch(() => {
          if (active) set({ path, error: true });
        });
    else if (path) set({ path, error: true });
    return () => {
      active = false;
    };
  }, [path, attempt]);
  useEffect(() => {
    // Signed links expire after 15 minutes. Refresh while the list is visible.
    const timer = window.setInterval(reload, 12 * 60000);
    window.addEventListener("online", reload);
    window.addEventListener("cls-files-synced", reload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", reload);
      window.removeEventListener("cls-files-synced", reload);
    };
  }, []);
  return { ...(state?.path === path ? state : {}), reload };
}
