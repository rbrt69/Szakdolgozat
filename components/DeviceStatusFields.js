import StatusSelect from "./StatusSelect";

export default function DeviceStatusFields({ form, statuses, onChange, errors }) {
  return (
    <>
      <div className="device-form-field">
        <label>
          Státusz
          <StatusSelect value={form.statusId} statuses={statuses.filter((status) => String(status.id) !== form.secondaryStatusId)} onChange={onChange} />
        </label>
        {errors.statusId && <small className="field-error">{errors.statusId}</small>}
      </div>
      <div className="device-form-field">
        <label>
          Második státusz
          <StatusSelect
            name="secondaryStatusId"
            value={form.secondaryStatusId}
            statuses={statuses.filter((status) => String(status.id) !== form.statusId)}
            onChange={onChange}
            placeholder="Nincs második státusz"
            label="Második státusz"
          />
        </label>
        {errors.secondaryStatusId && <small className="field-error">{errors.secondaryStatusId}</small>}
      </div>
    </>
  );
}
