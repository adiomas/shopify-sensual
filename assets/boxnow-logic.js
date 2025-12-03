/**
 * BOX NOW Croatia - Fixed Logic
 * PROBLEM FIXES:
 * 1. Removed infinite loop caused by multiple listeners
 * 2. Added quantity change monitoring for dynamic shipping updates
 * 3. Fixed map opening mechanism
 */

(function() {
  'use strict';
  
  let selectedMethod = null;
  let boxnowLocationSelected = false;
  let isInitialized = false;
  let mapCheckInterval = null;
  let processingMapOpen = false;
  
  const FREE_SHIPPING_THRESHOLD = 13500; // 135 EUR in cents
  
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  
  function init() {
    if (isInitialized) {
      console.log('[BOX NOW] Already initialized, skipping');
      return;
    }
    isInitialized = true;
    console.log('[BOX NOW] Initializing...');
    
    // Always check terms checkbox
    checkTermsCheckbox();
    
    const widget = document.querySelector('.boxnow-widget');
    if (!widget) {
      enableCheckout();
      return;
    }
    
    const isCroatia = widget.dataset.isCroatia === 'HR';
    
    if (!isCroatia) {
      enableCheckout();
      return;
    }
    
    // For Croatia - enable checkout by default (no selection required)
    enableCheckout();
    
    // Setup event listeners
    setupRadioButtons();
    setupFindButton();
    monitorBoxNowMap();
    syncZipInputs();
    setupQuantityListeners(); // NEW: Listen for quantity changes
    
    // Initial shipping update
    updateShippingPrices();
    
    // Check if location was previously selected (restore state)
    restorePreviousSelection();
    
    console.log('[BOX NOW] Initialized with quantity monitoring');
  }
  
  function restorePreviousSelection() {
    try {
      const wasSelected = sessionStorage.getItem('boxnow_selection_confirmed');
      const locationName = sessionStorage.getItem('boxnow_location_name');
      
      if (wasSelected === 'true') {
        console.log('[BOX NOW] Restoring previous selection:', locationName);
        
        // Check if wrapper-response still has the data
        const response = document.getElementById('wrapper-response');
        if (response && response.innerHTML.length > 50) {
          const checkedRadio = response.querySelector('input[type="radio"]:checked');
          if (checkedRadio && checkedRadio.value.includes('BOX NOW')) {
            // Data is still there, restore UI
            boxnowLocationSelected = true;
            
            const badge = document.querySelector('.boxnow-location__selected');
            const text = document.querySelector('.boxnow-location__selected-text');
            const form = document.querySelector('.boxnow-location__form');
            
            if (text && locationName) {
              text.textContent = `Selected: ${locationName}`;
            }
            if (badge) badge.style.display = 'flex';
            if (form) form.style.display = 'none';
            
            console.log('[BOX NOW] ✓ Previous selection restored');
          }
        }
      }
    } catch(e) {
      console.warn('[BOX NOW] Could not restore previous selection:', e);
    }
  }
  
  function setupRadioButtons() {
    const radioButtons = document.querySelectorAll('input[name="shipping_method"]');
    radioButtons.forEach(radio => {
      radio.addEventListener('change', handleMethodChange);
    });
  }
  
  function setupQuantityListeners() {
    // Listen to ALL cart quantity inputs
    const quantityInputs = document.querySelectorAll('[data-cart-quantity]');
    
    quantityInputs.forEach(input => {
      // Input event for direct typing
      input.addEventListener('input', debounce(handleQuantityChange, 500));
      
      // Change event for +/- buttons
      input.addEventListener('change', handleQuantityChange);
    });
    
    // Listen to +/- buttons
    document.addEventListener('click', function(e) {
      if (e.target.matches('[data-plus-quantity-cart], [data-minus-quantity-cart]')) {
        setTimeout(handleQuantityChange, 300);
      }
    });
    
    console.log('[BOX NOW] Quantity listeners attached');
  }
  
  function handleQuantityChange() {
    console.log('[BOX NOW] Quantity changed, updating cart...');
    
    // Wait for cart to update
    setTimeout(() => {
      fetchCartAndUpdate();
    }, 500);
  }
  
  function fetchCartAndUpdate() {
    fetch('/cart.js')
      .then(response => response.json())
      .then(cart => {
        const cartTotal = cart.total_price;
        console.log('[BOX NOW] Cart total:', cartTotal, 'Threshold:', FREE_SHIPPING_THRESHOLD);
        
        // Update widget with new cart total
        const widget = document.querySelector('.boxnow-widget');
        if (widget) {
          widget.dataset.cartTotal = cartTotal;
        }
        
        // Update shipping prices
        updateShippingPrices(cartTotal);
      })
      .catch(error => {
        console.error('[BOX NOW] Error fetching cart:', error);
      });
  }
  
  function updateShippingPrices(cartTotal) {
    if (!cartTotal) {
      const widget = document.querySelector('.boxnow-widget');
      cartTotal = widget ? parseInt(widget.dataset.cartTotal) : 0;
    }
    
    const isFreeShipping = cartTotal >= FREE_SHIPPING_THRESHOLD;
    
    console.log('[BOX NOW] Updating shipping UI. Free shipping:', isFreeShipping);
    
    // Update banner visibility
    const banner = document.querySelector('.boxnow-banner');
    if (banner) {
      if (isFreeShipping) {
        banner.style.display = 'flex';
        banner.classList.remove('hidden');
      } else {
        banner.style.display = 'none';
        banner.classList.add('hidden');
      }
    }
    
    // Update Standard Delivery
    const standardOption = document.querySelector('.boxnow-option:not(.boxnow-option--boxnow)');
    if (standardOption) {
      const name = standardOption.querySelector('.boxnow-option__name');
      const price = standardOption.querySelector('.boxnow-option__price');
      
      if (name) {
        name.textContent = isFreeShipping ? 'Free Delivery' : 'Standard Delivery';
      }
      
      if (price) {
        if (isFreeShipping) {
          price.innerHTML = '<strong>FREE</strong>';
        } else {
          price.textContent = '€6.00';
        }
      }
    }
    
    // Update BOX NOW price
    const boxnowOption = document.querySelector('.boxnow-option--boxnow');
    if (boxnowOption) {
      const price = boxnowOption.querySelector('.boxnow-option__price');
      
      if (price) {
        if (isFreeShipping) {
          price.innerHTML = '<strong>FREE</strong>';
        } else {
          price.textContent = '€2.99';
        }
      }
    }
    
    console.log('[BOX NOW] ✓ Shipping prices updated');
  }
  
  function setupFindButton() {
    const findBtn = document.querySelector('.boxnow-location__button');
    if (findBtn) {
      findBtn.addEventListener('click', handleFindLocations);
    }
    
    // Change location button
    document.addEventListener('click', function(e) {
      if (e.target.classList.contains('boxnow-location__change')) {
        e.preventDefault();
        e.stopPropagation();
        console.log('[BOX NOW] User clicked "Change" button');
        handleChangeLocation(e);
      }
    });
  }
  
  function syncZipInputs() {
    // Sync visible input with hidden input for BOX NOW
    const visibleInput = document.getElementById('address_zip');
    const hiddenInput = document.getElementById('address_zip_hidden');
    
    if (visibleInput && hiddenInput) {
      visibleInput.addEventListener('input', function() {
        hiddenInput.value = visibleInput.value;
      });
      
      // Initial sync
      if (visibleInput.value) {
        hiddenInput.value = visibleInput.value;
      }
    }
  }
  
  function handleMethodChange(e) {
    const value = e.target.value;
    selectedMethod = value;
    
    // Update visual selection
    document.querySelectorAll('.boxnow-option').forEach(opt => {
      opt.classList.remove('selected');
    });
    e.target.closest('.boxnow-option').classList.add('selected');
    
    // Hide banner
    const banner = document.querySelector('.boxnow-banner');
    if (banner) {
      banner.classList.add('hidden');
    }
    
    const locationSelector = document.querySelector('.boxnow-location');
    
    if (value === 'boxnow') {
      // Show location selector
      if (locationSelector) {
        locationSelector.style.display = 'block';
      }
      
      // Check if location already selected
      if (boxnowLocationSelected) {
        enableCheckout();
      } else {
        // Disable checkout until location is selected
        disableCheckout();
      }
    } else {
      // Standard delivery
      if (locationSelector) {
        locationSelector.style.display = 'none';
      }
      enableCheckout();
    }
    
    console.log('[BOX NOW] Method selected:', value);
  }
  
  function handleFindLocations(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    
    // Prevent double-clicking
    if (processingMapOpen) {
      console.log('[BOX NOW] Already processing map open, ignoring...');
      return;
    }
    
    processingMapOpen = true;
    
    const zipInput = document.getElementById('address_zip');
    const hiddenZipInput = document.getElementById('address_zip_hidden');
    
    if (!zipInput) {
      console.error('[BOX NOW] ZIP input not found');
      processingMapOpen = false;
      return;
    }
    
    const zip = zipInput.value.trim();
    
    if (!zip) {
      alert('Please enter your postal code');
      zipInput.focus();
      processingMapOpen = false;
      return;
    }
    
    // Sync to hidden input
    if (hiddenZipInput) {
      hiddenZipInput.value = zip;
    }
    
    console.log('[BOX NOW] Triggering BOX NOW map for ZIP:', zip);
    
    // Add loading state
    const btn = document.querySelector('.boxnow-location__button');
    if (btn) {
      btn.classList.add('loading');
      btn.disabled = true;
      btn.textContent = 'Loading...';
    }
    
    // Wait a bit, then trigger BOX NOW
    setTimeout(() => {
      triggerBoxNowMap();
      
      // Reset button after delay
      setTimeout(() => {
        if (btn) {
          btn.classList.remove('loading');
          btn.disabled = false;
          btn.textContent = 'Select';
        }
        processingMapOpen = false;
      }, 2000);
    }, 100);
  }
  
  function triggerBoxNowMap() {
    // Method 1: Click the hidden .get-rates button
    const getRatesBtn = document.querySelector('#shipping-calculator .get-rates');
    if (getRatesBtn) {
      console.log('[BOX NOW] Method 1: Clicking get-rates button');
      getRatesBtn.click();
      
      // Wait and check if map opened
      setTimeout(() => {
        const mapContainer = document.getElementById('boxnowmap');
        if (mapContainer && mapContainer.children.length > 0) {
          console.log('[BOX NOW] ✓ Map opened successfully');
          return;
        }
        
        // If map didn't open, try method 2
        console.log('[BOX NOW] Map not opened, trying method 2...');
        tryOpenMapViaRadio();
      }, 800);
    } else {
      console.warn('[BOX NOW] get-rates button not found, trying alternative method');
      tryOpenMapViaRadio();
    }
  }
  
  function tryOpenMapViaRadio() {
    // Check if BOX NOW created shipping options
    const response = document.getElementById('wrapper-response');
    if (!response) {
      console.error('[BOX NOW] wrapper-response not found');
      return;
    }
    
    // Check if response has content
    const hasContent = response.innerHTML.trim().length > 0;
    
    if (!hasContent) {
      console.log('[BOX NOW] Response is empty, waiting for BOX NOW to load...');
      
      // Wait for BOX NOW to populate response (max 3 seconds)
      let attempts = 0;
      const maxAttempts = 6; // 6 * 500ms = 3 seconds
      
      const checkInterval = setInterval(() => {
        attempts++;
        const html = response.innerHTML.trim();
        
        if (html.length > 0) {
          console.log('[BOX NOW] Response populated, trying to open map...');
          clearInterval(checkInterval);
          tryOpenMapViaRadio(); // Retry
        } else if (attempts >= maxAttempts) {
          console.warn('[BOX NOW] Response still empty after waiting. Trying direct method...');
          clearInterval(checkInterval);
          
          // Try calling setBoxNowModal directly if available
          if (typeof window.setBoxNowModal === 'function') {
            console.log('[BOX NOW] Attempting window.setBoxNowModal() directly');
            window.setBoxNowModal();
          } else {
            console.error('[BOX NOW] Cannot open map - no response and no setBoxNowModal function');
          }
        }
      }, 500);
      
      return;
    }
    
    // Look for BOX NOW radio button
    const boxnowRadio = response.querySelector('input[type="radio"][value*="BOX NOW"], input[type="radio"][value*="Box Now"]');
    
    if (boxnowRadio) {
      // If already checked, uncheck it first (for "Change" scenario)
      if (boxnowRadio.checked) {
        console.log('[BOX NOW] Radio already checked, unchecking first...');
        boxnowRadio.checked = false;
        // Trigger change event
        boxnowRadio.dispatchEvent(new Event('change', { bubbles: true }));
      }
      
      console.log('[BOX NOW] Found BOX NOW radio, clicking it...');
      boxnowRadio.click();
      
      // Check if this triggered the modal
      setTimeout(() => {
        const mapContainer = document.getElementById('boxnowmap');
        if (mapContainer && mapContainer.children.length > 0) {
          console.log('[BOX NOW] ✓ Map opened via radio click');
        } else {
          console.warn('[BOX NOW] Map still not opened. Trying alternative...');
          
          // Try calling setBoxNowModal if it exists globally
          if (typeof window.setBoxNowModal === 'function') {
            console.log('[BOX NOW] Attempting window.setBoxNowModal()');
            window.setBoxNowModal();
          }
        }
      }, 500);
    } else {
      console.warn('[BOX NOW] BOX NOW radio option not found in response');
      console.log('[BOX NOW] Response content:', response.innerHTML.substring(0, 200));
      
      // Try calling setBoxNowModal directly
      if (typeof window.setBoxNowModal === 'function') {
        console.log('[BOX NOW] Attempting window.setBoxNowModal() as fallback');
        window.setBoxNowModal();
      }
    }
  }
  
  // REMOVED checkIfMapOpened() - was causing infinite loop
  
  function handleChangeLocation(e) {
    // Verify this is intentional user action
    if (e) {
      console.log('[BOX NOW] Change location clicked by user');
    } else {
      console.warn('[BOX NOW] handleChangeLocation called without event - may be accidental');
    }
    
    boxnowLocationSelected = false;
    
    const selectedBadge = document.querySelector('.boxnow-location__selected');
    const form = document.querySelector('.boxnow-location__form');
    const response = document.getElementById('wrapper-response');
    
    // Clear UI state
    if (selectedBadge) selectedBadge.style.display = 'none';
    if (form) form.style.display = 'block';
    
    // IMPORTANT: DON'T clear response.innerHTML immediately!
    // We need it to trigger the map. The response will be replaced when BOX NOW 
    // returns new data after clicking "Select" button.
    // Only clear the checked state so BOX NOW knows to show map again
    if (response) {
      const checkedRadio = response.querySelector('input[type="radio"]:checked');
      if (checkedRadio) {
        checkedRadio.checked = false;
        console.log('[BOX NOW] Unchecked previous selection');
      }
    }
    
    // Clear localStorage and sessionStorage
    try {
      localStorage.removeItem('boxnow_selected_location');
      sessionStorage.removeItem('boxnow_selection_confirmed');
      sessionStorage.removeItem('boxnow_location_name');
    } catch(e) {
      console.warn('[BOX NOW] Error clearing storage:', e);
    }
    
    if (selectedMethod === 'boxnow') {
      disableCheckout();
    }
    
    console.log('[BOX NOW] Location reset - please select new location');
    console.log('[BOX NOW] Response preserved for map trigger');
  }
  
  function monitorBoxNowMap() {
    const mapContainer = document.getElementById('boxnowmap');
    if (!mapContainer) return;
    
    let wasMapOpen = false;
    
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          const isMapOpen = mapContainer.children.length > 0;
          
          if (isMapOpen && !wasMapOpen) {
            // Map just opened
            console.log('[BOX NOW] Map opened');
            wasMapOpen = true;
            setupCloseButton();
            
            // Start checking for location selection (only while map is open)
            startMapCheckInterval();
            
          } else if (!isMapOpen && wasMapOpen) {
            // Map just closed
            console.log('[BOX NOW] Map closed');
            wasMapOpen = false;
            
            // Stop checking
            stopMapCheckInterval();
            
            // ALWAYS check for location selection when map closes
            // This ensures UI updates even if location was already selected (Change scenario)
            setTimeout(() => {
              const wasSelectedBefore = boxnowLocationSelected;
              
              // Check for new/updated location
              checkIfLocationSelected();
              
              // If location changed, UI will be updated by markLocationAsSelected(true)
              if (boxnowLocationSelected && wasSelectedBefore) {
                console.log('[BOX NOW] Map closed, location confirmed/updated');
              } else if (boxnowLocationSelected && !wasSelectedBefore) {
                console.log('[BOX NOW] Location was successfully selected');
              } else {
                console.log('[BOX NOW] Map closed without selection');
                showLocationPrompt();
              }
            }, 1000);
          }
        }
      });
    });
    
    observer.observe(mapContainer, {
      childList: true,
      subtree: false
    });
    
    console.log('[BOX NOW] Map monitor attached (no infinite loop)');
  }
  
  function startMapCheckInterval() {
    // Clear any existing interval
    stopMapCheckInterval();
    
    let autoCloseScheduled = false;
    
    // Check every 1.5 seconds ONLY while map is open (faster checking)
    mapCheckInterval = setInterval(() => {
      const mapContainer = document.getElementById('boxnowmap');
      if (!mapContainer || mapContainer.children.length === 0) {
        // Map closed, stop checking
        stopMapCheckInterval();
        return;
      }
      
      // Always check for location selection (even if already selected, to detect changes)
      const wasSelectedBefore = boxnowLocationSelected;
      checkIfLocationSelected();
      
      // If newly selected or changed, auto-close map after a moment
      if (boxnowLocationSelected && !autoCloseScheduled) {
        // Only auto-close if this is a new selection (not just an update)
        if (!wasSelectedBefore) {
          autoCloseScheduled = true;
          console.log('[BOX NOW] Location detected, auto-closing map in 2s...');
          
          // Stop interval immediately to avoid re-checking
          stopMapCheckInterval();
          
          setTimeout(() => {
            if (mapContainer.children.length > 0) {
              mapContainer.innerHTML = '';
              console.log('[BOX NOW] Map auto-closed after selection');
            }
          }, 2000);
        } else {
          // Location was updated (Change scenario), close map but don't schedule again
          console.log('[BOX NOW] Location updated, closing map...');
          setTimeout(() => {
            if (mapContainer.children.length > 0) {
              mapContainer.innerHTML = '';
              console.log('[BOX NOW] Map closed after location update');
            }
          }, 1000);
        }
      }
    }, 1500);
    
    console.log('[BOX NOW] Started location check interval (1.5s)');
  }
  
  function stopMapCheckInterval() {
    if (mapCheckInterval) {
      clearInterval(mapCheckInterval);
      mapCheckInterval = null;
      console.log('[BOX NOW] Stopped location check interval');
    }
  }
  
  function setupCloseButton() {
    const mapContainer = document.getElementById('boxnowmap');
    if (!mapContainer) return;
    
    // Remove any existing custom close button
    const existingBtn = document.querySelector('.boxnow-custom-close');
    if (existingBtn) existingBtn.remove();
    
    // Create close button
    const closeBtn = document.createElement('button');
    closeBtn.className = 'boxnow-custom-close';
    closeBtn.innerHTML = '×';
    closeBtn.setAttribute('aria-label', 'Close map');
    
    closeBtn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      
      console.log('[BOX NOW] User clicked close button');
      
      // BEFORE closing, check if location was selected
      checkIfLocationSelectedBeforeClose();
      
      // Wait a bit to allow BOX NOW to save data, then close
      setTimeout(() => {
        mapContainer.innerHTML = '';
        console.log('[BOX NOW] Map closed');
      }, 300);
    });
    
    mapContainer.appendChild(closeBtn);
    console.log('[BOX NOW] Close button added');
    
    // Also listen for BOX NOW's internal close buttons
    setTimeout(() => {
      monitorBoxNowInternalButtons(mapContainer);
    }, 1000);
  }
  
  function monitorBoxNowInternalButtons(mapContainer) {
    // Listen for clicks on BOX NOW's internal "Select" or "Confirm" buttons
    const observer = new MutationObserver(() => {
      // Look for BOX NOW's confirm button
      const confirmBtn = mapContainer.querySelector('button[class*="confirm"], button[class*="select"], .btn-primary, .btn-success');
      
      if (confirmBtn && !confirmBtn.dataset.listenerAdded) {
        confirmBtn.dataset.listenerAdded = 'true';
        
        console.log('[BOX NOW] Found internal confirm button, attaching listener');
        
        confirmBtn.addEventListener('click', function() {
          console.log('[BOX NOW] User confirmed location selection');
          
          // Wait for BOX NOW to process
          setTimeout(() => {
            checkIfLocationSelectedBeforeClose();
            
            // Auto-close map after selection
            setTimeout(() => {
              mapContainer.innerHTML = '';
            }, 500);
          }, 500);
        });
      }
    });
    
    observer.observe(mapContainer, {
      childList: true,
      subtree: true
    });
  }
  
  function checkIfLocationSelectedBeforeClose() {
    console.log('[BOX NOW] Checking for location selection before closing...');
    
    // Check wrapper-response immediately
    const response = document.getElementById('wrapper-response');
    if (response) {
      const html = response.innerHTML;
      
      // Check for checked radio button (means location was selected)
      const checkedRadio = response.querySelector('input[type="radio"]:checked');
      if (checkedRadio) {
        const value = checkedRadio.value || '';
        if (value.includes('BOX NOW') || value.includes('Box Now')) {
          console.log('[BOX NOW] ✓ Location selected (found checked radio)');
          markLocationAsSelected(true); // Force update UI
          return true;
        }
      }
      
      // Check for any BOX NOW content in response
      if (html.length > 50 && (html.includes('BOX NOW') || html.includes('Box Now'))) {
        console.log('[BOX NOW] ✓ Location data found in response');
        markLocationAsSelected(true); // Force update UI
        return true;
      }
    }
    
    // Check localStorage
    try {
      const stored = localStorage.getItem('boxnow_selected_location');
      if (stored && stored !== 'null') {
        const parsed = JSON.parse(stored);
        if (parsed && (parsed.name || parsed.title || parsed.location || parsed.address)) {
          console.log('[BOX NOW] ✓ Location found in localStorage');
          markLocationAsSelected(true); // Force update UI
          return true;
        }
      }
    } catch(e) {}
    
    // If already selected but no new data found, that's OK
    if (boxnowLocationSelected) {
      console.log('[BOX NOW] Location already confirmed, no new selection');
      return true;
    }
    
    console.log('[BOX NOW] ⚠ No location selected');
    return false;
  }
  
  function checkIfLocationSelected() {
    const wasAlreadySelected = boxnowLocationSelected;
    
    console.log('[BOX NOW] Checking if location is selected...', wasAlreadySelected ? '(already selected, checking for updates)' : '');
    
    // Method 1: Check wrapper-response for checked radio
    const responseContainer = document.getElementById('wrapper-response');
    if (responseContainer) {
      const html = responseContainer.innerHTML;
      
      // Look for checked radio button first (most reliable)
      const checkedRadio = responseContainer.querySelector('input[type="radio"]:checked');
      if (checkedRadio) {
        const value = checkedRadio.value || '';
        const label = checkedRadio.nextElementSibling || checkedRadio.closest('label');
        const text = label ? label.textContent : '';
        
        // Must be BOX NOW option and not empty
        if ((value.includes('BOX NOW') || value.includes('Box Now') || text.includes('BOX NOW')) && 
            (value.length > 10 || text.length > 10)) {
          
          // Get current location name to compare
          const currentLocationName = getSelectedLocationName();
          const storedLocationName = sessionStorage.getItem('boxnow_location_name');
          
          // If location changed or not yet selected, update
          if (!wasAlreadySelected || (currentLocationName && storedLocationName && currentLocationName !== storedLocationName)) {
            console.log('[BOX NOW] ✓ Found checked BOX NOW radio', wasAlreadySelected ? '(location changed)' : '(new selection)');
            markLocationAsSelected(true); // Force update
            return;
          } else if (wasAlreadySelected) {
            console.log('[BOX NOW] Location unchanged, skipping update');
            return;
          }
        }
      }
      
      // Check for selection indicators in HTML
      const lowerHTML = html.toLowerCase();
      if (html.length > 100 && (
          lowerHTML.includes('selected') || 
          lowerHTML.includes('odabrano') || 
          lowerHTML.includes('success') ||
          lowerHTML.includes('checked')
      )) {
        // Check if location name changed
        const currentLocationName = getSelectedLocationName();
        const storedLocationName = sessionStorage.getItem('boxnow_location_name');
        
        if (!wasAlreadySelected || (currentLocationName && storedLocationName && currentLocationName !== storedLocationName)) {
          console.log('[BOX NOW] ✓ Found selection indicator in response', wasAlreadySelected ? '(location changed)' : '');
          markLocationAsSelected(true); // Force update
          return;
        }
      }
    }
    
    // Method 2: Check localStorage
    try {
      const stored = localStorage.getItem('boxnow_selected_location');
      if (stored && stored !== 'null' && stored !== '{}') {
        const parsed = JSON.parse(stored);
        // Verify it has actual data
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          if (parsed.name || parsed.title || parsed.location || parsed.address || parsed.id) {
            // Compare with stored name
            const storedLocationName = sessionStorage.getItem('boxnow_location_name');
            const currentName = parsed.name || parsed.title || parsed.location || parsed.address;
            
            if (!wasAlreadySelected || (currentName && storedLocationName && currentName !== storedLocationName)) {
              console.log('[BOX NOW] ✓ Found location in localStorage:', parsed, wasAlreadySelected ? '(location changed)' : '');
              markLocationAsSelected(true); // Force update
              return;
            }
          }
        }
      }
    } catch(e) {
      console.log('[BOX NOW] localStorage check failed:', e);
    }
    
    // Method 3: Check Shopify cart attributes
    if (window.Shopify?.cart?.attributes) {
      const attrs = window.Shopify.cart.attributes;
      const cartLocation = attrs.boxnow_location || attrs['Box Now Location'] || attrs._boxnow;
      if (cartLocation) {
        const storedLocationName = sessionStorage.getItem('boxnow_location_name');
        
        if (!wasAlreadySelected || (cartLocation && storedLocationName && cartLocation !== storedLocationName)) {
          console.log('[BOX NOW] ✓ Found location in cart attributes', wasAlreadySelected ? '(location changed)' : '');
          markLocationAsSelected(true); // Force update
          return;
        }
      }
    }
    
    if (wasAlreadySelected) {
      console.log('[BOX NOW] Location already selected and unchanged');
    } else {
      console.log('[BOX NOW] ✗ No location selected yet');
    }
  }
  
  function showLocationPrompt() {
    // Only show if BOX NOW method is selected
    if (selectedMethod !== 'boxnow') return;
    
    console.log('[BOX NOW] Showing location prompt');
    
    const form = document.querySelector('.boxnow-location__form');
    const selectedBadge = document.querySelector('.boxnow-location__selected');
    
    // Make sure form is visible and badge is hidden
    if (form) form.style.display = 'block';
    if (selectedBadge) selectedBadge.style.display = 'none';
    
    // Show a subtle alert
    const locationContainer = document.querySelector('.boxnow-location');
    if (locationContainer) {
      // Remove any existing alert
      const existingAlert = locationContainer.querySelector('.boxnow-alert');
      if (existingAlert) existingAlert.remove();
      
      // Create new alert
      const alert = document.createElement('div');
      alert.className = 'boxnow-alert';
      alert.style.cssText = 'padding: 10px; background: #fff3cd; border: 1px solid #ffc107; border-radius: 4px; margin-top: 10px; font-size: 13px; color: #856404;';
      alert.innerHTML = '⚠️ Please select a BOX NOW location to continue';
      
      locationContainer.appendChild(alert);
      
      // Remove after 5 seconds
      setTimeout(() => {
        if (alert && alert.parentNode) {
          alert.remove();
        }
      }, 5000);
    }
  }
  
  function markLocationAsSelected(forceUpdate = false) {
    const wasAlreadySelected = boxnowLocationSelected;
    
    if (boxnowLocationSelected && !forceUpdate) {
      console.log('[BOX NOW] Location already marked as selected, checking if update needed...');
      // Still check if location name changed (for "Change" scenario)
      const currentName = getSelectedLocationName();
      const storedName = sessionStorage.getItem('boxnow_location_name');
      
      if (currentName && storedName && currentName !== storedName) {
        console.log('[BOX NOW] Location name changed, updating UI...');
        forceUpdate = true; // Force update if name changed
      } else if (!forceUpdate) {
        console.log('[BOX NOW] Location unchanged, skipping update');
        return;
      }
    }
    
    console.log('[BOX NOW] Marking/updating location as selected...');
    boxnowLocationSelected = true;
    
    // Try to get location name from BOX NOW
    const locationName = getSelectedLocationName();
    
    const selectedBadge = document.querySelector('.boxnow-location__selected');
    const selectedText = document.querySelector('.boxnow-location__selected-text');
    const form = document.querySelector('.boxnow-location__form');
    
    // Remove any alert if present
    const alert = document.querySelector('.boxnow-alert');
    if (alert) alert.remove();
    
    // ALWAYS update text with location name (ensure no price)
    if (selectedText && locationName) {
      // Clean location name one more time to remove any price
      let cleanName = locationName
        .replace(/\d+[\.,]?\d*\s*(EUR|€|HRK|kn|RSD|din)/gi, '')
        .replace(/\d+[\.,]?\d*\s*€/gi, '')
        .replace(/€\s*\d+[\.,]?\d*/gi, '')
        .replace(/\d+[\.,]?\d*\s*EUR/gi, '')
        .replace(/\d+[\.,]\d{2}/g, '')
        .replace(/\s*-\s*delivery/gi, '') // Remove "- delivery" suffix
        .replace(/\s+/g, ' ')
        .trim();
      
      // Always update text (even if already selected)
      selectedText.textContent = `Selected: ${cleanName}`;
      console.log('[BOX NOW] Updated badge text to:', cleanName);
      
      // Also remove any price elements that might be in the badge
      if (selectedBadge) {
        const priceElements = selectedBadge.querySelectorAll('[class*="price"], [class*="cost"], .price, .cost, [class*="amount"]');
        priceElements.forEach(el => {
          el.style.display = 'none';
          el.remove();
        });
        
        // Remove any text nodes that contain price patterns
        const walker = document.createTreeWalker(
          selectedBadge,
          NodeFilter.SHOW_TEXT,
          null,
          false
        );
        
        let node;
        while (node = walker.nextNode()) {
          const text = node.textContent;
          if (text && (/\d+[\.,]?\d*\s*(EUR|€|HRK|kn)/gi.test(text) || /\d+[\.,]\d{2}/.test(text))) {
            node.textContent = text.replace(/\d+[\.,]?\d*\s*(EUR|€|HRK|kn|RSD|din)/gi, '').replace(/\d+[\.,]\d{2}/g, '').trim();
          }
        }
      }
    }
    
    // Always update UI visibility
    if (selectedBadge) {
      selectedBadge.style.display = 'flex';
      if (wasAlreadySelected) {
        console.log('[BOX NOW] Badge already shown, ensuring visibility');
      } else {
        console.log('[BOX NOW] Badge shown');
      }
    }
    if (form) {
      form.style.display = 'none';
      if (wasAlreadySelected) {
        console.log('[BOX NOW] Form already hidden, ensuring state');
      } else {
        console.log('[BOX NOW] Form hidden');
      }
    }
    
    // Store selection state in sessionStorage for persistence
    try {
      sessionStorage.setItem('boxnow_selection_confirmed', 'true');
      sessionStorage.setItem('boxnow_location_name', locationName);
    } catch(e) {
      console.warn('[BOX NOW] Could not save to sessionStorage:', e);
    }
    
    if (selectedMethod === 'boxnow') {
      enableCheckout();
    }
    
    console.log('[BOX NOW] ✓ Location selected/updated:', locationName);
  }
  
  function getSelectedLocationName() {
    // Method 1: Check localStorage
    try {
      const stored = localStorage.getItem('boxnow_selected_location');
      if (stored && stored !== 'null') {
        const parsed = JSON.parse(stored);
        if (parsed) {
          if (parsed.name) return parsed.name;
          if (parsed.title) return parsed.title;
          if (parsed.address) return parsed.address;
          if (parsed.location) return parsed.location;
        }
      }
    } catch(e) {
      console.log('[BOX NOW] Error parsing localStorage:', e);
    }
    
    // Method 2: Check wrapper-response for selected location
    const response = document.getElementById('wrapper-response');
    if (response) {
      const html = response.innerHTML;
      
      // Look for "checked" radio button first
      const checkedRadio = response.querySelector('input[type="radio"]:checked');
      if (checkedRadio) {
        // Try to get label text
        const label = checkedRadio.closest('label') || checkedRadio.nextElementSibling;
        if (label) {
          let text = label.textContent.trim();
          // Clean up the text
          text = text.replace(/\s+/g, ' ').split('\n')[0].trim();
          // Remove "BOX NOW -" prefix if exists
          text = text.replace(/^BOX\s*NOW\s*-?\s*/i, '').trim();
          
          // Remove price patterns (EUR, €, HRK, kn, etc.)
          text = text.replace(/\d+[\.,]?\d*\s*(EUR|€|HRK|kn|RSD|din)/gi, '').trim();
          text = text.replace(/\d+[\.,]?\d*\s*€/gi, '').trim();
          text = text.replace(/€\s*\d+[\.,]?\d*/gi, '').trim();
          text = text.replace(/\d+[\.,]?\d*\s*EUR/gi, '').trim();
          
          // Remove any remaining price-like patterns
          text = text.replace(/\d+[\.,]\d{2}/g, '').trim();
          
          // Clean up extra spaces
          text = text.replace(/\s+/g, ' ').trim();
          
          if (text.length > 3) {
            return text;
          }
        }
        
        // Try to get from value attribute
        const value = checkedRadio.value;
        if (value && value.length > 10) {
          const match = value.match(/BOX\s*NOW\s*-\s*(.+)/i);
          if (match && match[1]) {
            return match[1].trim();
          }
        }
      }
      
      // Try to extract any location pattern
      const patterns = [
        /Zagreb\s*-\s*[^<\n]+/i,
        /Split\s*-\s*[^<\n]+/i,
        /Rijeka\s*-\s*[^<\n]+/i,
        /Osijek\s*-\s*[^<\n]+/i,
        /BOX\s*NOW\s*-\s*([^<\n]+)/i
      ];
      
      for (const pattern of patterns) {
        const matches = html.match(pattern);
        if (matches && matches[0]) {
          let location = matches[0].trim();
          location = location.replace(/^BOX\s*NOW\s*-?\s*/i, '').trim();
          
          // Remove price patterns
          location = location.replace(/\d+[\.,]?\d*\s*(EUR|€|HRK|kn|RSD|din)/gi, '').trim();
          location = location.replace(/\d+[\.,]?\d*\s*€/gi, '').trim();
          location = location.replace(/€\s*\d+[\.,]?\d*/gi, '').trim();
          location = location.replace(/\d+[\.,]?\d*\s*EUR/gi, '').trim();
          location = location.replace(/\d+[\.,]\d{2}/g, '').trim();
          location = location.replace(/\s+/g, ' ').trim();
          
          if (location.length > 3) {
            return location;
          }
        }
      }
    }
    
    // Method 3: Check cart attributes
    if (window.Shopify?.cart?.attributes) {
      const attrs = window.Shopify.cart.attributes;
      if (attrs.boxnow_location) return attrs.boxnow_location;
      if (attrs['Box Now Location']) return attrs['Box Now Location'];
    }
    
    // Default
    return 'BOX NOW Location';
  }
  
  function enableCheckout() {
    const buttons = document.querySelectorAll('.cart__checkout-button');
    buttons.forEach(btn => {
      btn.disabled = false;
      btn.classList.remove('button-disabled');
      btn.removeAttribute('title');
    });
    checkTermsCheckbox();
    console.log('[BOX NOW] ✓ Checkout enabled');
  }
  
  function disableCheckout() {
    const buttons = document.querySelectorAll('.cart__checkout-button');
    buttons.forEach(btn => {
      btn.disabled = true;
      btn.classList.add('button-disabled');
      btn.setAttribute('title', 'Please select a BOX NOW location');
    });
    console.log('[BOX NOW] ✗ Checkout disabled - waiting for location');
  }
  
  function checkTermsCheckbox() {
    const checkbox = document.querySelector('input[name="checkout_checkbox"]');
    if (checkbox && !checkbox.checked) {
      checkbox.checked = true;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  
  // Utility: Debounce function to prevent too many calls
  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }
  
  // Debug function to check current state
  function debugBoxNowState() {
    console.log('=== BOX NOW DEBUG STATE ===');
    console.log('Selected Method:', selectedMethod);
    console.log('Location Selected:', boxnowLocationSelected);
    console.log('Processing Map Open:', processingMapOpen);
    
    // Check wrapper-response
    const response = document.getElementById('wrapper-response');
    if (response) {
      console.log('Wrapper Response HTML length:', response.innerHTML.length);
      console.log('Wrapper Response snippet:', response.innerHTML.substring(0, 200));
      
      const checkedRadio = response.querySelector('input[type="radio"]:checked');
      console.log('Checked Radio:', checkedRadio ? checkedRadio.value : 'NONE');
    } else {
      console.log('Wrapper Response: NOT FOUND');
    }
    
    // Check localStorage
    try {
      const stored = localStorage.getItem('boxnow_selected_location');
      console.log('localStorage:', stored ? JSON.parse(stored) : 'EMPTY');
    } catch(e) {
      console.log('localStorage: ERROR', e);
    }
    
    // Check map state
    const map = document.getElementById('boxnowmap');
    console.log('Map container children:', map ? map.children.length : 'NO MAP');
    
    console.log('=========================');
  }
  
  // Global API
  window.BoxNowShipping = {
    selectMethod: function(method) {
      const radio = document.querySelector(`input[value="${method}"]`);
      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event('change'));
      }
    },
    locationSelected: function() {
      markLocationAsSelected(true); // Force update UI
    },
    reset: function() {
      selectedMethod = null;
      boxnowLocationSelected = false;
      const form = document.querySelector('.boxnow-location__form');
      const badge = document.querySelector('.boxnow-location__selected');
      if (form) form.style.display = 'block';
      if (badge) badge.style.display = 'none';
      
      // Clear all storage
      try {
        localStorage.removeItem('boxnow_selected_location');
        sessionStorage.removeItem('boxnow_selection_confirmed');
        sessionStorage.removeItem('boxnow_location_name');
      } catch(e) {}
      
      console.log('[BOX NOW] Reset completed');
    },
    updateShipping: function() {
      fetchCartAndUpdate();
    },
    debug: function() {
      debugBoxNowState();
    }
  };
  
  console.log('[BOX NOW] Script loaded successfully');
  console.log('[BOX NOW] Use window.BoxNowShipping.debug() to check current state');
  
})();
