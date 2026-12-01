import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";

import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-4",
        caption: "flex justify-center pt-1 relative items-center",
        caption_label: "text-base font-medium",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          buttonVariants({ variant: "outline" }),
          "h-btn-sm w-btn-sm bg-transparent p-0 opacity-50 hover:opacity-100",
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell: "text-text-secondary rounded-btn w-btn-md font-normal text-sm",
        row: "flex w-full mt-2",
        cell: "h-btn-md w-btn-md text-center text-base p-0 relative [&:has([aria-selected].day-range-end)]:rounded-r-md [&:has([aria-selected].day-outside)]:bg-btn-ghost-hover-bg [&:has([aria-selected])]:bg-btn-ghost-hover-bg first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
        day: cn(buttonVariants({ variant: "ghost" }), "h-btn-md w-btn-md p-0 font-normal aria-selected:opacity-100"),
        day_range_end: "day-range-end",
        day_selected:
          "bg-btn-primary-bg text-btn-primary-text hover:bg-btn-primary-bg hover:text-btn-primary-text focus:bg-btn-primary-bg focus:text-btn-primary-text",
        day_today: "bg-btn-ghost-hover-bg text-text",
        day_outside:
          "day-outside text-text-secondary opacity-50 aria-selected:bg-btn-ghost-hover-bg aria-selected:text-text-secondary aria-selected:opacity-30",
        day_disabled: "text-text-secondary opacity-50",
        day_range_middle: "aria-selected:bg-btn-ghost-hover-bg aria-selected:text-text",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: ({ ..._props }) => <ChevronLeft className="h-4 w-4" />,
        IconRight: ({ ..._props }) => <ChevronRight className="h-4 w-4" />,
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
