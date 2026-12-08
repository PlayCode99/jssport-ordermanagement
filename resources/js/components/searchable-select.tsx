import { Check, ChevronsUpDown } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from '@/components/ui/command';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type SearchableOption = {
    /** What goes back to the caller. */
    value: string;
    /** What the person reads and types against. */
    label: string;
    /** A second line — a position, a code — shown under the label. */
    hint?: string | null;
};

type SearchableSelectProps = {
    value: string;
    options: SearchableOption[];
    onChange: (value: string) => void;
    /** Shown on the button when nothing matches the value. */
    placeholder: string;
    /** Shown in the search box. */
    searchPlaceholder: string;
    /** Shown when the search matches nothing. */
    emptyLabel: string;
    /** Names the control for people who cannot see the button's text. */
    ariaLabel: string;
    className?: string;
    contentClassName?: string;
};

/**
 * A dropdown you can also type into.
 *
 * A plain select is fine for a handful of options; at forty names it means
 * scrolling a list looking for one person. This keeps the dropdown — the
 * whole list is still there to browse — and adds a search box over it, so
 * somebody who knows the name types three letters instead.
 *
 * The filtering is cmdk's own, which matches on the text it is given rather
 * than only the start of it, so typing part of a surname finds the person.
 */
export function SearchableSelect({
    value,
    options,
    onChange,
    placeholder,
    searchPlaceholder,
    emptyLabel,
    ariaLabel,
    className,
    contentClassName,
}: SearchableSelectProps) {
    const [open, setOpen] = useState(false);
    const selected = options.find((option) => option.value === value) ?? null;

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    aria-label={ariaLabel}
                    className={cn(
                        'w-full justify-between bg-white font-normal',
                        className,
                    )}
                >
                    <span className="truncate">
                        {selected?.label ?? placeholder}
                    </span>
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                className={cn(
                    'w-[var(--radix-popover-trigger-width)] p-0',
                    contentClassName,
                )}
            >
                <Command>
                    <CommandInput placeholder={searchPlaceholder} />
                    <CommandList>
                        <CommandEmpty>{emptyLabel}</CommandEmpty>
                        <CommandGroup>
                            {options.map((option) => (
                                <CommandItem
                                    key={option.value}
                                    // cmdk searches this, not the markup, so
                                    // the hint is searchable too: typing a
                                    // position finds everybody in it.
                                    value={`${option.label} ${option.hint ?? ''}`}
                                    onSelect={() => {
                                        onChange(option.value);
                                        setOpen(false);
                                    }}
                                >
                                    <Check
                                        className={cn(
                                            'mr-2 size-4 shrink-0',
                                            option.value === value
                                                ? 'opacity-100'
                                                : 'opacity-0',
                                        )}
                                    />
                                    <span className="flex min-w-0 flex-col">
                                        <span className="truncate">
                                            {option.label}
                                        </span>
                                        {option.hint ? (
                                            <span className="truncate text-xs text-slate-500">
                                                {option.hint}
                                            </span>
                                        ) : null}
                                    </span>
                                </CommandItem>
                            ))}
                        </CommandGroup>
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
}
