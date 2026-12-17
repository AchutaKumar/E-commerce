import { useCallback, useEffect, useState } from "react";
import {
    Briefcase,
    Check,
    CheckCircle2,
    Edit3,
    Home,
    Loader2,
    MapPin,
    Phone,
    Plus,
    Star,
    Trash2,
    X,
} from "lucide-react";
import { authFetch } from "../utils/auth.js";
import { apiUrl } from "../utils/api.js";
import { useToast } from "../context/ToastContext.jsx";
import "../static/DeliveryAddressSection.css";

const EMPTY_FORM = {
    full_name: "",
    mobile_number: "",
    alternate_mobile_number: "",
    house_flat_building: "",
    apartment_society: "",
    street_road: "",
    area_locality: "",
    landmark: "",
    country: "India",
    state: "",
    city: "",
    district: "",
    pin_code: "",
    address_type: "home",
    is_default: false,
};

const ADDRESS_TYPE_OPTIONS = [
    { value: "home", label: "Home", Icon: Home },
    { value: "work", label: "Work", Icon: Briefcase },
    { value: "other", label: "Other", Icon: MapPin },
];

function validatePhone(value, label, required) {
    const cleaned = (value || "").trim();
    if (!cleaned) {
        return required ? `${label} is required.` : "";
    }
    if (!/^\+?[0-9][0-9\s().-]*$/.test(cleaned)) {
        return `Enter a valid ${label.toLowerCase()}.`;
    }
    const digits = cleaned.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) {
        return `${label} must contain 10 to 15 digits.`;
    }
    return "";
}

function validateAddressForm(values) {
    const errors = {};
    const requiredFields = [
        ["full_name", "Full name is required."],
        ["house_flat_building", "House / Flat / Building number is required."],
        ["apartment_society", "Apartment / Society name is required."],
        ["street_road", "Street / Road is required."],
        ["area_locality", "Area / Locality is required."],
        ["country", "Country is required."],
        ["state", "State is required."],
        ["city", "City is required."],
        ["district", "District is required."],
    ];

    for (const [key, msg] of requiredFields) {
        if (!(values[key] || "").trim()) {
            errors[key] = msg;
        }
    }

    const mobileErr = validatePhone(values.mobile_number, "Mobile number", true);
    if (mobileErr) errors.mobile_number = mobileErr;

    const altErr = validatePhone(values.alternate_mobile_number, "Alternate mobile number", false);
    if (altErr) errors.alternate_mobile_number = altErr;

    const pin = (values.pin_code || "").trim();
    const pinDigits = pin.replace(/\D/g, "");
    if (!pin) {
        errors.pin_code = "PIN code is required.";
    } else if (!/^[A-Za-z0-9\s-]{4,12}$/.test(pin) || pinDigits.length < 4) {
        errors.pin_code = "Enter a valid PIN / Postal Code (4–12 characters).";
    }

    return errors;
}

function pickBestAddress(list, preferredId) {
    if (!Array.isArray(list) || list.length === 0) return null;
    if (preferredId != null) {
        const match = list.find((item) => item.id === preferredId);
        if (match) return match;
    }
    return list.find((item) => item.is_default) || list[0];
}

function getAddressTypeMeta(type) {
    return ADDRESS_TYPE_OPTIONS.find((opt) => opt.value === type) || ADDRESS_TYPE_OPTIONS[0];
}

export default function DeliveryAddressSection({
    selectionMode = false,
    selectedAddressId = null,
    onSelectAddress = null,
    title,
    subtitle,
}) {
    const { showToast } = useToast();

    const [addresses, setAddresses] = useState([]);
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState("");

    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [formValues, setFormValues] = useState(EMPTY_FORM);
    const [formErrors, setFormErrors] = useState({});
    const [submitError, setSubmitError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const [settingDefaultId, setSettingDefaultId] = useState(null);
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);
    const [deletingId, setDeletingId] = useState(null);

    const notifySelection = useCallback(
        (addr) => {
            if (typeof onSelectAddress === "function") {
                onSelectAddress(addr || null);
            }
        },
        [onSelectAddress]
    );

    const loadAddresses = useCallback(
        async (preferredId = null) => {
            setLoading(true);
            setFetchError("");
            try {
                const res = await authFetch(apiUrl("/api/addresses/"));
                const data = await res.json().catch(() => []);
                if (!res.ok) {
                    throw new Error(data?.error || "Unable to load saved addresses.");
                }
                const list = Array.isArray(data) ? data : [];
                setAddresses(list);
                notifySelection(pickBestAddress(list, preferredId));
            } catch (err) {
                setFetchError(err.message || "Unable to load saved addresses.");
            } finally {
                setLoading(false);
            }
        },
        [notifySelection]
    );

    useEffect(() => {
        let active = true;
        authFetch(apiUrl("/api/addresses/"))
            .then(async (res) => {
                const data = await res.json().catch(() => []);
                if (!res.ok) {
                    throw new Error(data?.error || "Unable to load saved addresses.");
                }
                return Array.isArray(data) ? data : [];
            })
            .then((list) => {
                if (!active) return;
                setAddresses(list);
                setFetchError("");
                notifySelection(pickBestAddress(list, null));
            })
            .catch((err) => {
                if (!active) return;
                setFetchError(err.message || "Unable to load saved addresses.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [notifySelection]);

    const openAddForm = () => {
        setEditingId(null);
        setFormValues({
            ...EMPTY_FORM,
            is_default: addresses.length === 0,
        });
        setFormErrors({});
        setSubmitError("");
        setConfirmDeleteId(null);
        setShowForm(true);
    };

    const openEditForm = (addr) => {
        setEditingId(addr.id);
        setFormValues({
            full_name: addr.full_name || "",
            mobile_number: addr.mobile_number || "",
            alternate_mobile_number: addr.alternate_mobile_number || "",
            house_flat_building: addr.house_flat_building || "",
            apartment_society: addr.apartment_society || "",
            street_road: addr.street_road || "",
            area_locality: addr.area_locality || "",
            landmark: addr.landmark || "",
            country: addr.country || "India",
            state: addr.state || "",
            city: addr.city || "",
            district: addr.district || "",
            pin_code: addr.pin_code || "",
            address_type: addr.address_type || "home",
            is_default: Boolean(addr.is_default),
        });
        setFormErrors({});
        setSubmitError("");
        setConfirmDeleteId(null);
        setShowForm(true);
    };

    const closeForm = () => {
        if (submitting) return;
        setShowForm(false);
        setEditingId(null);
        setFormErrors({});
        setSubmitError("");
    };

    const handleFieldChange = (e) => {
        const { name, value, type, checked } = e.target;
        const nextVal = type === "checkbox" ? checked : value;
        setFormValues((prev) => ({ ...prev, [name]: nextVal }));
        if (formErrors[name]) {
            setFormErrors((prev) => {
                const copy = { ...prev };
                delete copy[name];
                return copy;
            });
        }
    };

    const handleSaveAddress = async (e) => {
        e.preventDefault();
        if (submitting) return;

        const clientErrors = validateAddressForm(formValues);
        if (Object.keys(clientErrors).length > 0) {
            setFormErrors(clientErrors);
            setSubmitError("Please fix the highlighted fields below.");
            return;
        }

        setSubmitting(true);
        setSubmitError("");
        try {
            const url = editingId ? `/api/addresses/${editingId}/` : "/api/addresses/";
            const method = editingId ? "PATCH" : "POST";
            const res = await authFetch(apiUrl(url), {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formValues),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const serverFieldErrors = {};
                Object.entries(data || {}).forEach(([k, v]) => {
                    if (k !== "error" && Array.isArray(v) && v.length > 0) {
                        serverFieldErrors[k] = String(v[0]);
                    }
                });
                if (Object.keys(serverFieldErrors).length > 0) {
                    setFormErrors(serverFieldErrors);
                }
                throw new Error(data.error || "Could not save delivery address.");
            }

            // Refresh full sorted list so default badge flips accurately on other cards
            const listRes = await authFetch(apiUrl("/api/addresses/"));
            const freshList = listRes.ok ? await listRes.json() : null;
            if (Array.isArray(freshList)) {
                setAddresses(freshList);
                const targetId = editingId ? (selectedAddressId || data.id) : data.id;
                const chosen = freshList.find((a) => a.id === targetId) || data;
                notifySelection(editingId && selectedAddressId !== editingId ? pickBestAddress(freshList, selectedAddressId) : chosen);
            } else {
                await loadAddresses(data.id);
            }

            showToast(editingId ? "Delivery address updated." : "Delivery address added.", "success");
            setShowForm(false);
            setEditingId(null);
            setFormErrors({});
        } catch (err) {
            setSubmitError(err.message || "Could not save delivery address.");
            showToast(err.message || "Could not save delivery address.", "error");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSetDefault = async (addr) => {
        if (settingDefaultId || deletingId) return;
        setSettingDefaultId(addr.id);
        try {
            const res = await authFetch(apiUrl(`/api/addresses/${addr.id}/set-default/`), {
                method: "POST",
                headers: { "Content-Type": "application/json" },
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Unable to update default address.");
            }
            const nextList = addresses
                .map((item) => ({
                    ...item,
                    is_default: item.id === addr.id,
                }))
                .sort((a, b) => Number(b.is_default) - Number(a.is_default));
            setAddresses(nextList);
            if (selectionMode) {
                notifySelection({ ...addr, ...data, is_default: true });
            }
            showToast("Default delivery address updated.", "success");
        } catch (err) {
            showToast(err.message || "Unable to update default address.", "error");
        } finally {
            setSettingDefaultId(null);
        }
    };

    const handleDeleteAddress = async (addrId) => {
        if (deletingId || settingDefaultId) return;
        setDeletingId(addrId);
        try {
            const res = await authFetch(apiUrl(`/api/addresses/${addrId}/`), {
                method: "DELETE",
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(data.error || "Unable to remove address.");
            }
            const remaining = Array.isArray(data.addresses)
                ? data.addresses
                : addresses.filter((item) => item.id !== addrId);
            setAddresses(remaining);
            setConfirmDeleteId(null);
            if (editingId === addrId) {
                closeForm();
            }
            const nextSelected =
                selectedAddressId === addrId
                    ? pickBestAddress(remaining, null)
                    : pickBestAddress(remaining, selectedAddressId);
            notifySelection(nextSelected);
            showToast("Delivery address deleted.", "info");
        } catch (err) {
            showToast(err.message || "Unable to remove address.", "error");
        } finally {
            setDeletingId(null);
        }
    };

    const sectionTitle = title || (selectionMode ? "Delivery Address" : "Saved Delivery Addresses");
    const sectionSubtitle =
        subtitle ||
        (selectionMode
            ? "Choose a saved address for this order or add a new delivery location."
            : "Manage your home, work, and saved recipient delivery addresses.");

    return (
        <section className="delivery-address-section" aria-label="Delivery addresses">
            <div className="address-section-header">
                <div className="address-section-heading">
                    <div className="address-title-row">
                        <h2>{sectionTitle}</h2>
                        {!loading && (
                            <span className="address-count-pill">
                                {addresses.length} {addresses.length === 1 ? "Address" : "Addresses"}
                            </span>
                        )}
                    </div>
                    <p className="address-section-subtitle">{sectionSubtitle}</p>
                </div>

                {showForm ? (
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm address-header-btn"
                        onClick={closeForm}
                        disabled={submitting}
                    >
                        <X size={15} aria-hidden="true" />
                        <span>Cancel</span>
                    </button>
                ) : (
                    <button
                        type="button"
                        className="btn btn-primary btn-sm address-header-btn"
                        onClick={openAddForm}
                    >
                        <Plus size={15} aria-hidden="true" />
                        <span>Add New Address</span>
                    </button>
                )}
            </div>

            {fetchError && (
                <div className="status-banner error address-error-banner" role="alert">
                    <span>{fetchError}</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadAddresses(selectedAddressId)}>
                        Retry
                    </button>
                </div>
            )}

            {showForm && (
                <form className="address-form-panel" onSubmit={handleSaveAddress} noValidate>
                    <div className="address-form-top">
                        <h3>{editingId ? "Edit Delivery Address" : "Add New Delivery Address"}</h3>
                        <p>Fields marked with * are required for courier dispatch.</p>
                    </div>

                    {submitError && (
                        <div className="status-banner error" role="alert">
                            <span>{submitError}</span>
                        </div>
                    )}

                    {/* 1. Personal Information */}
                    <fieldset className="address-fieldset">
                        <legend className="address-legend">Personal Information</legend>
                        <div className="address-form-grid">
                            <div className="field-group address-span-2">
                                <label htmlFor="addr-full-name" className="field-label">Full Name *</label>
                                <input
                                    id="addr-full-name"
                                    name="full_name"
                                    type="text"
                                    autoComplete="name"
                                    value={formValues.full_name}
                                    onChange={handleFieldChange}
                                    placeholder="Recipient's full name"
                                    className={`field-input ${formErrors.full_name ? "input-invalid" : ""}`}
                                />
                                {formErrors.full_name && <span className="address-field-error">{formErrors.full_name}</span>}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-mobile" className="field-label">Mobile Number *</label>
                                <input
                                    id="addr-mobile"
                                    name="mobile_number"
                                    type="tel"
                                    autoComplete="tel"
                                    value={formValues.mobile_number}
                                    onChange={handleFieldChange}
                                    placeholder="+91 9876543210"
                                    className={`field-input ${formErrors.mobile_number ? "input-invalid" : ""}`}
                                />
                                {formErrors.mobile_number && <span className="address-field-error">{formErrors.mobile_number}</span>}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-alt-mobile" className="field-label">
                                    Alternate Mobile Number <span className="address-optional">(Optional)</span>
                                </label>
                                <input
                                    id="addr-alt-mobile"
                                    name="alternate_mobile_number"
                                    type="tel"
                                    value={formValues.alternate_mobile_number}
                                    onChange={handleFieldChange}
                                    placeholder="Backup contact number"
                                    className={`field-input ${formErrors.alternate_mobile_number ? "input-invalid" : ""}`}
                                />
                                {formErrors.alternate_mobile_number && (
                                    <span className="address-field-error">{formErrors.alternate_mobile_number}</span>
                                )}
                            </div>
                        </div>
                    </fieldset>

                    {/* 2. Address Information */}
                    <fieldset className="address-fieldset">
                        <legend className="address-legend">Address Information</legend>
                        <div className="address-form-grid">
                            <div className="field-group">
                                <label htmlFor="addr-house" className="field-label">House / Flat / Building Number *</label>
                                <input
                                    id="addr-house"
                                    name="house_flat_building"
                                    type="text"
                                    value={formValues.house_flat_building}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Flat 402, Tower B"
                                    className={`field-input ${formErrors.house_flat_building ? "input-invalid" : ""}`}
                                />
                                {formErrors.house_flat_building && (
                                    <span className="address-field-error">{formErrors.house_flat_building}</span>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-apartment" className="field-label">Apartment / Society Name *</label>
                                <input
                                    id="addr-apartment"
                                    name="apartment_society"
                                    type="text"
                                    value={formValues.apartment_society}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Palm Meadows Residency"
                                    className={`field-input ${formErrors.apartment_society ? "input-invalid" : ""}`}
                                />
                                {formErrors.apartment_society && (
                                    <span className="address-field-error">{formErrors.apartment_society}</span>
                                )}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-street" className="field-label">Street / Road *</label>
                                <input
                                    id="addr-street"
                                    name="street_road"
                                    type="text"
                                    value={formValues.street_road}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., 100 Feet Road"
                                    className={`field-input ${formErrors.street_road ? "input-invalid" : ""}`}
                                />
                                {formErrors.street_road && <span className="address-field-error">{formErrors.street_road}</span>}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-area" className="field-label">Area / Locality *</label>
                                <input
                                    id="addr-area"
                                    name="area_locality"
                                    type="text"
                                    value={formValues.area_locality}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Indiranagar"
                                    className={`field-input ${formErrors.area_locality ? "input-invalid" : ""}`}
                                />
                                {formErrors.area_locality && <span className="address-field-error">{formErrors.area_locality}</span>}
                            </div>

                            <div className="field-group address-span-2">
                                <label htmlFor="addr-landmark" className="field-label">
                                    Landmark <span className="address-optional">(Optional)</span>
                                </label>
                                <input
                                    id="addr-landmark"
                                    name="landmark"
                                    type="text"
                                    value={formValues.landmark}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Opposite Central Metro Station"
                                    className="field-input"
                                />
                            </div>
                        </div>
                    </fieldset>

                    {/* 3. Location Information */}
                    <fieldset className="address-fieldset">
                        <legend className="address-legend">Location Information</legend>
                        <div className="address-form-grid">
                            <div className="field-group">
                                <label htmlFor="addr-country" className="field-label">Country *</label>
                                <input
                                    id="addr-country"
                                    name="country"
                                    type="text"
                                    autoComplete="country-name"
                                    value={formValues.country}
                                    onChange={handleFieldChange}
                                    placeholder="India"
                                    className={`field-input ${formErrors.country ? "input-invalid" : ""}`}
                                />
                                {formErrors.country && <span className="address-field-error">{formErrors.country}</span>}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-state" className="field-label">State *</label>
                                <input
                                    id="addr-state"
                                    name="state"
                                    type="text"
                                    value={formValues.state}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Karnataka"
                                    className={`field-input ${formErrors.state ? "input-invalid" : ""}`}
                                />
                                {formErrors.state && <span className="address-field-error">{formErrors.state}</span>}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-city" className="field-label">City *</label>
                                <input
                                    id="addr-city"
                                    name="city"
                                    type="text"
                                    autoComplete="address-level2"
                                    value={formValues.city}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Bengaluru"
                                    className={`field-input ${formErrors.city ? "input-invalid" : ""}`}
                                />
                                {formErrors.city && <span className="address-field-error">{formErrors.city}</span>}
                            </div>

                            <div className="field-group">
                                <label htmlFor="addr-district" className="field-label">District *</label>
                                <input
                                    id="addr-district"
                                    name="district"
                                    type="text"
                                    value={formValues.district}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., Bengaluru Urban"
                                    className={`field-input ${formErrors.district ? "input-invalid" : ""}`}
                                />
                                {formErrors.district && <span className="address-field-error">{formErrors.district}</span>}
                            </div>

                            <div className="field-group address-span-2">
                                <label htmlFor="addr-pin" className="field-label">PIN Code *</label>
                                <input
                                    id="addr-pin"
                                    name="pin_code"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="postal-code"
                                    value={formValues.pin_code}
                                    onChange={handleFieldChange}
                                    placeholder="e.g., 560038"
                                    className={`field-input ${formErrors.pin_code ? "input-invalid" : ""}`}
                                />
                                {formErrors.pin_code && <span className="address-field-error">{formErrors.pin_code}</span>}
                            </div>
                        </div>
                    </fieldset>

                    {/* 4. Address Preferences */}
                    <fieldset className="address-fieldset address-fieldset-last">
                        <legend className="address-legend">Address Preferences</legend>
                        <div className="address-preferences-row">
                            <div className="address-type-picker" role="radiogroup" aria-label="Address type">
                                {ADDRESS_TYPE_OPTIONS.map((opt) => {
                                    const Icon = opt.Icon;
                                    const active = formValues.address_type === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            className={`address-type-chip ${active ? "active" : ""}`}
                                            onClick={() =>
                                                setFormValues((prev) => ({ ...prev, address_type: opt.value }))
                                            }
                                        >
                                            <Icon size={14} aria-hidden="true" />
                                            <span>{opt.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            <label className="address-default-checkbox">
                                <input
                                    type="checkbox"
                                    name="is_default"
                                    checked={formValues.is_default}
                                    onChange={handleFieldChange}
                                />
                                <span>Set as Default Address</span>
                            </label>
                        </div>
                    </fieldset>

                    <div className="address-form-actions">
                        <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={closeForm}
                            disabled={submitting}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={submitting}
                        >
                            {submitting ? (
                                <>
                                    <Loader2 size={15} className="addr-spin" aria-hidden="true" />
                                    <span>Saving Address…</span>
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 size={15} aria-hidden="true" />
                                    <span>{editingId ? "Update Address" : "Save Address"}</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            )}

            {loading ? (
                <div className="address-loading-grid" aria-label="Loading delivery addresses">
                    <div className="address-skeleton-card" />
                    <div className="address-skeleton-card" />
                </div>
            ) : addresses.length === 0 ? (
                <div className="empty-state-panel address-empty-state">
                    <div className="address-empty-icon">
                        <MapPin size={24} aria-hidden="true" />
                    </div>
                    <h3>No saved delivery addresses yet</h3>
                    <p>
                        Save your residential or workplace address for faster checkout and accurate courier updates.
                    </p>
                    {!showForm && (
                        <button type="button" className="btn btn-primary" onClick={openAddForm}>
                            <Plus size={16} aria-hidden="true" />
                            <span>Add Delivery Address</span>
                        </button>
                    )}
                </div>
            ) : (
                <div className="saved-addresses-grid">
                    {addresses.map((addr) => {
                        const typeMeta = getAddressTypeMeta(addr.address_type);
                        const TypeIcon = typeMeta.Icon;
                        const isSelected = selectionMode && selectedAddressId === addr.id;
                        const isBusyDefault = settingDefaultId === addr.id;
                        const isConfirmingDelete = confirmDeleteId === addr.id;
                        const isDeleting = deletingId === addr.id;

                        return (
                            <article
                                key={addr.id}
                                className={`saved-address-card ${isSelected ? "selected" : ""} ${addr.is_default ? "is-default" : ""}`}
                                data-address-id={addr.id}
                            >
                                <div className="address-card-header">
                                    <div className="address-card-identity">
                                        <h3>{addr.full_name}</h3>
                                        <div className="address-card-badges">
                                            <span className="address-type-badge">
                                                <TypeIcon size={12} aria-hidden="true" />
                                                <span>{addr.address_type_label || typeMeta.label}</span>
                                            </span>
                                            {addr.is_default && (
                                                <span className="address-default-badge">
                                                    <Star size={11} aria-hidden="true" />
                                                    <span>Default</span>
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {selectionMode && isSelected && (
                                        <span className="address-selected-pill">
                                            <Check size={12} aria-hidden="true" />
                                            <span>Selected</span>
                                        </span>
                                    )}
                                </div>

                                <p className="address-card-lines">{addr.formatted_address}</p>

                                <div className="address-card-meta">
                                    <span className="address-meta-item">
                                        <Phone size={13} aria-hidden="true" />
                                        <span>{addr.mobile_number}</span>
                                        {addr.alternate_mobile_number ? (
                                            <span className="address-alt-tag">
                                                {" "}&middot; Alt: {addr.alternate_mobile_number}
                                            </span>
                                        ) : null}
                                    </span>
                                    <span className="address-pin-pill">PIN: {addr.pin_code}</span>
                                </div>

                                {isConfirmingDelete ? (
                                    <div className="address-delete-confirm">
                                        <span>Remove this address?</span>
                                        <div className="address-confirm-btns">
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() => setConfirmDeleteId(null)}
                                                disabled={isDeleting}
                                            >
                                                Keep
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-sm address-danger-btn"
                                                onClick={() => handleDeleteAddress(addr.id)}
                                                disabled={isDeleting}
                                            >
                                                {isDeleting ? "Deleting…" : "Confirm Delete"}
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="address-card-actions">
                                        {selectionMode && (
                                            <button
                                                type="button"
                                                className={`btn btn-sm ${isSelected ? "btn-primary" : "btn-secondary"}`}
                                                onClick={() => notifySelection(addr)}
                                                aria-pressed={isSelected}
                                            >
                                                {isSelected ? (
                                                    <>
                                                        <Check size={14} aria-hidden="true" />
                                                        <span>Selected</span>
                                                    </>
                                                ) : (
                                                    <span>Select Address</span>
                                                )}
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            className="address-action-link"
                                            onClick={() => openEditForm(addr)}
                                        >
                                            <Edit3 size={13} aria-hidden="true" />
                                            <span>Edit</span>
                                        </button>

                                        {!addr.is_default && (
                                            <button
                                                type="button"
                                                className="address-action-link"
                                                onClick={() => handleSetDefault(addr)}
                                                disabled={isBusyDefault}
                                            >
                                                {isBusyDefault ? (
                                                    <Loader2 size={13} className="addr-spin" aria-hidden="true" />
                                                ) : (
                                                    <Star size={13} aria-hidden="true" />
                                                )}
                                                <span>{isBusyDefault ? "Updating…" : "Set Default"}</span>
                                            </button>
                                        )}

                                        <button
                                            type="button"
                                            className="address-action-link address-action-delete"
                                            onClick={() => setConfirmDeleteId(addr.id)}
                                        >
                                            <Trash2 size={13} aria-hidden="true" />
                                            <span>Delete</span>
                                        </button>
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
