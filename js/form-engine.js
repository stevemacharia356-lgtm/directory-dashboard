// ============================================
// DYNAMIC NICHE FIELDS — FIRESTORE FIRST
// ============================================

let dynamicFieldsCache = {};
let persistedFieldsCache = {};

async function ensureNicheBookingFields(nicheSlug, nicheName, existingFields, forceRegenerate = false) {
  const key = String(nicheSlug || '').toLowerCase().trim();
  if (!key) return [];
  try {
    const fn = functions.httpsCallable('getOrGenerateBookingForm');
    const res = await fn({
      nicheSlug: key,
      nicheName: nicheName || key,
      existingFields: existingFields || [],
      forceRegenerate: Boolean(forceRegenerate)
    });
    return (res.data && res.data.bookingFormFields) || [];
  } catch (error) {
    console.warn('Could not generate bookingFormFields:', error);
    return [];
  }
}

async function saveNicheFieldsToFirestore(nicheSlug, fields, layout) {
  const key = nicheSlug.toLowerCase();
  const docRef = db.collection('nicheFields').doc(key);
  try {
    const doc = await docRef.get();
    if (doc.exists && doc.data().layout) {
      console.log('Niche fields and layout already saved for:', key);
      if (!Array.isArray(doc.data().bookingFormFields) || doc.data().bookingFormFields.length === 0) {
        ensureNicheBookingFields(key, key, doc.data().fields || fields, false);
      }
      return doc.data().fields;
    }
    
    // Save fields AND layout (merge preserves galleryCategories / bookingFormFields)
    await docRef.set({
      nicheSlug: key,
      fields: fields,
      layout: layout || null,
      createdAt: (doc.exists && doc.data().createdAt) ? doc.data().createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }, { merge: true });
    console.log('Saved new niche fields and layout to Firestore:', key);

    // Trigger 1: Generate AI booking form fields for this niche
    await ensureNicheBookingFields(key, key, fields, false);

    return fields;
  } catch (error) {
    console.error('Failed to save niche fields:', error);
    return fields;
  }
}

async function loadNicheFieldsFromFirestore(nicheSlug) {
  const key = nicheSlug.toLowerCase();
  if (persistedFieldsCache[key]) return persistedFieldsCache[key];
  try {
    const doc = await db.collection('nicheFields').doc(key).get();
    if (doc.exists) {
      const data = doc.data();
      persistedFieldsCache[key] = data.fields;
      return data.fields;
    }
    return null;
  } catch (error) {
    console.error('Failed to load niche fields:', error);
    return null;
  }
}

// ============================================
// FETCH FIELDS AND LAYOUT FROM GEMINI
// ============================================

async function fetchNicheFieldsFromGemini(nicheName) {
  // STEP 1: Get the fields
  const getFieldsFn = functions.httpsCallable('getNicheFields');
  const fieldsResult = await getFieldsFn({ nicheName: nicheName });
  const fields = fieldsResult.data.fields || [];
  
  // Add nicheSpecificKey to each field
  fields.forEach(f => { f.nicheSpecificKey = f.fieldName; });

  // STEP 2: Get the layout based on the fields
  let layout = null;
  try {
    const getLayoutFn = functions.httpsCallable('generateNicheLayout');
    const layoutResult = await getLayoutFn({ nicheName: nicheName, fields: fields });
    layout = layoutResult.data.layout;
  } catch (error) {
    console.warn('Could not generate layout, falling back to default:', error);
  }

  return { fields, layout };
}

// ============================================
// HELPER: CLEAN LABEL (Fix camelCase)
// ============================================
function formatLabel(str) {
  if (!str) return '';
  const result = str.replace(/([A-Z])/g, ' $1');
  return result.charAt(0).toUpperCase() + result.slice(1);
}

// ============================================
// MAIN — RENDER NICHE FORM
// ============================================

async function renderNicheForm(nicheSlug, containerElement, existingData) {
  containerElement.innerHTML = '<p style="color:#666;">Loading fields for ' + nicheSlug + '...</p>';

  // ALWAYS try Firestore first
  let fields = await loadNicheFieldsFromFirestore(nicheSlug);

  if (!fields) {
    // If not in Firestore, fetch from AI and save
    try {
      const result = await fetchNicheFieldsFromGemini(nicheSlug);
      fields = result.fields;
      dynamicFieldsCache[nicheSlug] = fields;
      // Save fields, layout, and bookingFormFields to Firestore
      await saveNicheFieldsToFirestore(nicheSlug, fields, result.layout);
    } catch (error) {
      console.error('Failed to fetch niche fields:', error);
      containerElement.innerHTML = '<div class="form-group"><label>Services / Products</label><input type="text" placeholder="Enter services comma separated"></div>';
      fields = [{ fieldName: 'services', label: 'Services / Products', inputType: 'text', required: false, nicheSpecificKey: 'services' }];
    }
  }

  // FILTER: Remove any Price-related fields AND Yes/No toggles
  const excludedKeywords = ['price', 'cost', 'rate', 'fee', 'pricing'];
  fields = fields.filter(field => {
    const name = (field.fieldName || '').toLowerCase();
    const label = (field.label || '').toLowerCase();
    
    // Strip price/cost keywords
    if (excludedKeywords.some(kw => name.includes(kw) || label.includes(kw))) return false;
    
    // Strip Yes/No toggles (per Strict Rules V1.8)
    if (field.inputType === 'toggle') return false;

    return true;
  });

  containerElement.innerHTML = '';

  fields.forEach(field => {
    const formGroup = document.createElement('div');
    formGroup.className = 'form-group';

    const label = document.createElement('label');
    
    // Use formatted label to fix camelCase if label is missing
    const displayLabel = field.label || formatLabel(field.fieldName);
    label.textContent = displayLabel + (field.required ? ' *' : '');
    formGroup.appendChild(label);

    if (field.inputType === 'text' || field.inputType === 'number') {
      const input = document.createElement('input');
      input.type = field.inputType;
      input.name = field.fieldName;
      input.placeholder = field.placeholder || '';
      if (field.required) input.required = true;
      if (existingData && existingData[field.nicheSpecificKey] !== undefined) {
        input.value = existingData[field.nicheSpecificKey];
      }
      formGroup.appendChild(input);
    }

    if (field.inputType === 'dropdown') {
      const select = document.createElement('select');
      select.name = field.fieldName;
      if (field.required) select.required = true;
      (field.options || []).forEach(opt => {
        const option = document.createElement('option');
        option.value = opt;
        option.textContent = opt;
        if (existingData && existingData[field.nicheSpecificKey] === opt) {
          option.selected = true;
        }
        select.appendChild(option);
      });
      formGroup.appendChild(select);
    }

    if (field.inputType === 'checkbox-group') {
      const checkboxContainer = document.createElement('div');
      checkboxContainer.style.display = 'flex';
      checkboxContainer.style.flexWrap = 'wrap';
      checkboxContainer.style.gap = '0.5rem';

      (field.options || []).forEach(opt => {
        const checkboxLabel = document.createElement('label');
        checkboxLabel.style.display = 'flex';
        checkboxLabel.style.alignItems = 'center';
        checkboxLabel.style.gap = '0.25rem';
        checkboxLabel.style.fontWeight = 'normal';
        checkboxLabel.style.fontSize = '0.9rem';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = opt;
        checkbox.name = field.fieldName;
        if (existingData && existingData[field.nicheSpecificKey] && existingData[field.nicheSpecificKey].includes(opt)) {
          checkbox.checked = true;
        }

        checkboxLabel.appendChild(checkbox);
        checkboxLabel.appendChild(document.createTextNode(opt));
        checkboxContainer.appendChild(checkboxLabel);
      });

      formGroup.appendChild(checkboxContainer);

      const customRow = document.createElement('div');
      customRow.style.display = 'flex';
      customRow.style.gap = '0.5rem';
      customRow.style.marginTop = '0.5rem';

      const customInput = document.createElement('input');
      customInput.type = 'text';
      customInput.placeholder = 'Add custom (comma separated)';
      customInput.style.flex = '1';

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.textContent = '+';
      addBtn.className = 'btn-secondary';
      addBtn.onclick = function() {
        const val = customInput.value.trim();
        if (val) {
          const items = val.split(',').map(s => s.trim()).filter(s => s);
          items.forEach(item => {
            const customLabel = document.createElement('label');
            customLabel.style.display = 'flex';
            customLabel.style.alignItems = 'center';
            customLabel.style.gap = '0.25rem';
            customLabel.style.fontWeight = 'normal';
            customLabel.style.fontSize = '0.9rem';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.value = item;
            cb.name = field.fieldName;
            cb.checked = true;
            cb.dataset.custom = 'true';
            customLabel.appendChild(cb);
            customLabel.appendChild(document.createTextNode(item));
            checkboxContainer.appendChild(customLabel);
          });
          customInput.value = '';
        }
      };

      customRow.appendChild(customInput);
      customRow.appendChild(addBtn);
      formGroup.appendChild(customRow);
    }

    containerElement.appendChild(formGroup);
  });

  return {
    getValues: function() {
      const values = {};
      fields.forEach(field => {
        if (field.inputType === 'checkbox-group') {
          const checked = containerElement.querySelectorAll(`input[name="${field.fieldName}"]:checked`);
          values[field.nicheSpecificKey] = Array.from(checked).map(cb => cb.value);
        } else {
          const inputEl = containerElement.querySelector(`input[name="${field.fieldName}"], select[name="${field.fieldName}"]`);
          if (inputEl) {
            values[field.nicheSpecificKey] = field.inputType === 'number' ? Number(inputEl.value) : inputEl.value;
          }
        }
      });
      return sanitizeFormValues(values);
    }
  };
}