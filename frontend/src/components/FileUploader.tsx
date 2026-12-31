import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { Loader2, Upload, FileSpreadsheet } from "lucide-react";
import { cn } from "@/lib/utils";

interface FileUploaderProps {
  onFileSelected: (file: File) => void;
  isLoading: boolean;
}

export function FileUploader({ onFileSelected, isLoading }: FileUploaderProps) {
  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (acceptedFiles.length > 0) {
        onFileSelected(acceptedFiles[0]);
      }
    },
    [onFileSelected]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "text/csv": [".csv"],
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [
        ".xlsx",
      ],
      "application/vnd.ms-excel": [".xls"],
    },
    multiple: false,
    disabled: isLoading,
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "cursor-pointer rounded-3xl border-2 border-dashed p-12 text-center transition-all",
        isDragActive
          ? "border-accent-400 bg-accent-50/60 dark:bg-accent-500/10"
          : "border-border bg-muted/30 hover:border-brand-300 hover:bg-brand-50/40 dark:hover:bg-brand-700/20",
        isLoading && "cursor-not-allowed opacity-60"
      )}
    >
      <input {...getInputProps()} />
      {isLoading ? (
        <div className="flex flex-col items-center gap-3">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-600 dark:bg-brand-700/40 dark:text-brand-100">
            <Loader2 className="h-8 w-8 animate-spin" />
          </span>
          <p className="text-lg font-extrabold tracking-tight text-foreground">Procesando el archivo...</p>
          <p className="text-sm text-muted-foreground">Puede tardar unos minutos si el archivo es grande.</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <span className={cn(
            "flex h-16 w-16 items-center justify-center rounded-3xl shadow-sm transition-colors",
            isDragActive ? "bg-accent-400 text-brand-900" : "bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400",
          )}>
            <FileSpreadsheet className="h-8 w-8" />
          </span>
          <div>
            <p className="text-lg font-extrabold tracking-tight text-foreground">
              {isDragActive ? "Suelta el archivo aquí" : "Arrastra un archivo CSV o Excel aquí"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">Formatos: .csv, .xlsx y .xls</p>
          </div>
          {!isDragActive && (
            <span className="inline-flex items-center gap-2 rounded-full bg-accent-400 px-5 py-2.5 text-sm font-bold text-brand-900 shadow-md shadow-accent-500/25">
              <Upload className="h-4 w-4" /> Elegir archivo
            </span>
          )}
        </div>
      )}
    </div>
  );
}
