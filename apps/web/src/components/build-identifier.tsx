import { cn } from "@/lib/utils";

interface BuildIdentifierProps {
  className?: string;
}

export function BuildIdentifier({ className }: BuildIdentifierProps) {
  const commit = import.meta.env.VITE_GIT_COMMIT;
  const buildTime = import.meta.env.VITE_BUILD_TIME;

  if (!commit && !buildTime) {
    return null;
  }

  const parsedBuildTime = buildTime ? new Date(buildTime) : null;
  const validBuildTime =
    parsedBuildTime && !Number.isNaN(parsedBuildTime.getTime())
      ? parsedBuildTime.toISOString()
      : null;

  return (
    <p
      data-slot="build-identifier"
      className={cn(
        "font-mono text-xs leading-relaxed break-words text-muted-foreground",
        className,
      )}
    >
      {commit ? `Build ${commit}` : null}
      {commit && (validBuildTime || buildTime) ? " · " : null}
      {validBuildTime ? (
        <time dateTime={validBuildTime}>Built {validBuildTime}</time>
      ) : buildTime ? (
        `Built ${buildTime}`
      ) : null}
    </p>
  );
}
