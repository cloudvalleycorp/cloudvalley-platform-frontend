import { useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ImageCropDialog } from "@/components/ImageCropDialog";
import { cn } from "@/lib/utils";
import { isAllowedImageType } from "@/lib/profile";

type Props = {
  imageUrl: string | null;
  fallback: string;
  shape?: "circle" | "square";
  size?: number;
  uploading: boolean;
  onSelect: (file: File) => void;
  hint?: string;
};

// Reusado por avatar de usuario (circle) y logo de startup (square) — el
// backend no tiene endpoint para quitar la imagen, solo subir/reemplazar,
// así que no hay botón "Quitar" acá (no hay nada real que llamar).
export function ImageUploadField({ imageUrl, fallback, shape = "circle", size = 64, uploading, onSelect, hint }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  return (
    <div className="flex items-center gap-4">
      <Avatar style={{ width: size, height: size }} className={cn(shape === "square" && "rounded-btn")}>
        <AvatarImage src={imageUrl ?? undefined} alt="" />
        <AvatarFallback className={cn(shape === "square" && "rounded-btn", "text-base font-medium")}>{fallback}</AvatarFallback>
      </Avatar>
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            aria-label={shape === "square" ? "Subir logo" : "Subir foto de perfil"}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                if (isAllowedImageType(file.type)) setPickedFile(file);
                else toast.error("Solo se aceptan imágenes PNG, JPG o WEBP.");
              }
              e.target.value = "";
            }}
          />
          <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? "Subiendo…" : imageUrl ? "Cambiar" : "Subir imagen"}
          </Button>
        </div>
        {hint && <p className="text-xs text-text-secondary">{hint}</p>}
      </div>
      <ImageCropDialog
        file={pickedFile}
        shape={shape}
        onCancel={() => setPickedFile(null)}
        onConfirm={(cropped) => {
          setPickedFile(null);
          onSelect(cropped);
        }}
      />
    </div>
  );
}
