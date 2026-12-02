import { useState, useEffect, useCallback } from "react";
import { supabase, q, BUCKET, imagesOnly, uploadTaskImages } from "../supabase";

export default function TaskImages({ taskId }) {
  const [images, setImages] = useState([]);

  const load = useCallback(async () => {
    try {
      const files = (await q(supabase.storage.from(BUCKET).list(`${taskId}`, { sortBy: { column: "name", order: "asc" } })))
        .filter((f) => !f.name.startsWith("."));
      if (!files.length) return setImages([]);
      const paths = files.map((f) => `${taskId}/${f.name}`);
      setImages(await q(supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)));
    } catch {
      setImages([]);
    }
  }, [taskId]);

  const upload = useCallback(async (files) => {
    const imgs = imagesOnly(files);
    if (!imgs.length) return;
    try {
      await uploadTaskImages(taskId, imgs);
    } catch (err) {
      alert(err.message || "Failed to upload image.");
    }
    load();
  }, [taskId, load]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (path) => {
    try {
      await q(supabase.storage.from(BUCKET).remove([path]));
      load();
    } catch {
      alert("Failed to delete image.");
    }
  };

  return (
    <ImagesSection
      images={images.map((i) => ({ key: i.path, src: i.signedUrl }))}
      onAdd={upload}
      onRemove={(img) => remove(img.key)}
    />
  );
}

// Shared images UI for the task view and the create form: header, Add button, Ctrl+V paste, grid, lightbox.
export function ImagesSection({ images, onAdd, onRemove }) {
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const onPaste = (e) => onAdd(e.clipboardData?.files);
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onAdd]);

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
          Images ({images.length})
        </h3>
        <label className="px-2 py-1 text-xs font-bold border border-neutral-200 dark:border-neutral-600 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 transition-all cursor-pointer">
          Add image
          <input type="file" accept="image/*" multiple hidden onChange={(e) => (onAdd(e.target.files), (e.target.value = ""))} />
        </label>
      </div>
      {images.length === 0 ? (
        <p className="text-sm text-neutral-400">No images. Add one or paste a screenshot (Ctrl+V). Claude sees them via get_task.</p>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {images.map((img) => (
            <div key={img.key} className="relative group">
              <img
                src={img.src}
                alt=""
                onClick={() => setOpen(img.src)}
                className="w-full aspect-square object-cover rounded-lg border border-neutral-200 dark:border-neutral-700 cursor-zoom-in"
              />
              <button
                type="button"
                onClick={() => onRemove(img)}
                aria-label="Delete image"
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white text-xs opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
      {open && (
        <div className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out" onClick={() => setOpen(null)}>
          <img src={open} alt="" className="max-w-full max-h-full rounded-lg" />
        </div>
      )}
    </div>
  );
}
