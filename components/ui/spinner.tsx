import { FadeArc } from "@/components/loading-ui/fade-arc"
import { cn } from "@/lib/utils"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <FadeArc
      className={cn("size-4 text-brand", className)}
      {...props}
    />
  )
}

export { Spinner }
