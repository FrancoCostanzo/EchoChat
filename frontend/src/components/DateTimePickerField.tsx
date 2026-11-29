import {
  Button,
  Calendar,
  DateField,
  DatePicker,
  Label,
  TimeField,
} from '@heroui/react';
import type { DateValue } from '@internationalized/date';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/* ─────────────────────────────────────────────────────────
   Selector de fecha y hora basado en HeroUI v3 (DatePicker
   + Calendar + TimeField), consistente con Lienzo Espacial
   y sincronizado con el idioma activo vía I18nProvider.
   ───────────────────────────────────────────────────────── */

export interface DateTimePickerFieldProps {
  value: DateValue | null;
  onChange: (value: DateValue | null) => void;
  label?: string;
  ariaLabel?: string;
  minValue?: DateValue;
  maxValue?: DateValue;
  isClearable?: boolean;
  isDisabled?: boolean;
  isInvalid?: boolean;
  variant?: DateField['GroupProps']['variant'];
  className?: string;
}

export default function DateTimePickerField({
  value,
  onChange,
  label,
  ariaLabel,
  minValue,
  maxValue,
  isClearable = false,
  isDisabled = false,
  isInvalid = false,
  variant = 'secondary',
  className,
}: DateTimePickerFieldProps) {
  const { t } = useTranslation();
  const accessibleLabel = ariaLabel ?? label ?? t('broadcasts.scheduleOptional');

  return (
    <DatePicker
      className={className ? `w-full ${className}` : 'w-full'}
      value={value}
      onChange={onChange}
      minValue={minValue}
      maxValue={maxValue}
      isDisabled={isDisabled}
      isInvalid={isInvalid}
      granularity="minute"
      hourCycle={24}
      hideTimeZone
      aria-label={accessibleLabel}
    >
      {({ state }) => (
        <>
          {label ? (
            <Label className="text-xs font-medium text-ink-200">{label}</Label>
          ) : null}
          <DateField.Group fullWidth variant={variant}>
            <DateField.Input>
              {(segment) => <DateField.Segment segment={segment} />}
            </DateField.Input>
            <DateField.Suffix>
              {isClearable && value ? (
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={t('common.clear')}
                  onPress={() => onChange(null)}
                  className="mr-0.5"
                >
                  <X size={14} />
                </Button>
              ) : null}
              <DatePicker.Trigger>
                <DatePicker.TriggerIndicator />
              </DatePicker.Trigger>
            </DateField.Suffix>
          </DateField.Group>
          <DatePicker.Popover className="flex max-w-none flex-col gap-3 p-3">
            <Calendar aria-label={accessibleLabel}>
              <Calendar.Header>
                <Calendar.YearPickerTrigger>
                  <Calendar.YearPickerTriggerHeading />
                  <Calendar.YearPickerTriggerIndicator />
                </Calendar.YearPickerTrigger>
                <Calendar.NavButton slot="previous" />
                <Calendar.NavButton slot="next" />
              </Calendar.Header>
              <Calendar.Grid>
                <Calendar.GridHeader>
                  {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                </Calendar.GridHeader>
                <Calendar.GridBody>
                  {(date) => <Calendar.Cell date={date} />}
                </Calendar.GridBody>
              </Calendar.Grid>
              <Calendar.YearPickerGrid>
                <Calendar.YearPickerGridBody>
                  {({ year }) => <Calendar.YearPickerCell year={year} />}
                </Calendar.YearPickerGridBody>
              </Calendar.YearPickerGrid>
            </Calendar>
            <div className="flex items-center justify-between gap-3 border-t border-(--panel-border) pt-2.5">
              <Label className="text-xs font-medium text-ink-200">
                {t('broadcasts.scheduleTime')}
              </Label>
              <TimeField
                aria-label={t('broadcasts.scheduleTime')}
                granularity="minute"
                hourCycle={24}
                hideTimeZone
                value={state.timeValue}
                onChange={(v) => {
                  if (v) state.setTimeValue(v);
                }}
              >
                <TimeField.Group variant="secondary">
                  <TimeField.Input>
                    {(segment) => <TimeField.Segment segment={segment} />}
                  </TimeField.Input>
                </TimeField.Group>
              </TimeField>
            </div>
          </DatePicker.Popover>
        </>
      )}
    </DatePicker>
  );
}
