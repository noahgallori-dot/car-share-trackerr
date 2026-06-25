// -------------------------------------------------------------
// APPLICATION STATE
// -------------------------------------------------------------
let state = {
  bookings: [],
  activeUser: localStorage.getItem('carshare_active_user') || null,
  currentDate: new Date(), // Focus date
  viewMode: 'month', // 'month' | 'week' | 'agenda'
  carFilter: 'all', // 'all' | 'impreza' | 'outback'
  syncOnline: false,
  selectedBooking: null // For details popover
};

// Available family members and their CSS variable classes
const FAMILY = {
  Mom: { name: 'Mom', theme: 'mom-theme', avatarClass: 'avatar-mom' },
  Dad: { name: 'Dad', theme: 'dad-theme', avatarClass: 'avatar-dad' },
  Violet: { name: 'Violet', theme: 'violet-theme', avatarClass: 'avatar-violet' },
  Noah: { name: 'Noah', theme: 'noah-theme', avatarClass: 'avatar-noah' }
};

// -------------------------------------------------------------
// INITIALIZATION
// -------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  initApp();
});

async function initApp() {
  // 1. Show profile selector if active user is not set
  if (!state.activeUser) {
    openProfileModal(false); // force selection, cannot close
  } else {
    updateActiveUserHeader();
  }

  // 2. Load Local Data first as immediate feedback
  loadLocalBookings();

  // 3. Initialize and connect to Supabase
  initSupabase();

  // 4. Set date controls
  setupDateControls();

  // 5. Render active view
  renderApp();
}

// -------------------------------------------------------------
// LOCAL DATA FALLBACK
// -------------------------------------------------------------
function loadLocalBookings() {
  const localData = localStorage.getItem('carshare_bookings');
  if (localData) {
    try {
      state.bookings = JSON.parse(localData);
    } catch (e) {
      console.error('Error parsing local storage bookings', e);
      state.bookings = [];
    }
  } else {
    // Generate beautiful mock data if completely empty, to show calendar in action
    state.bookings = getMockBookings();
    saveLocalBookings();
  }
}

function saveLocalBookings() {
  localStorage.setItem('carshare_bookings', JSON.stringify(state.bookings));
  updateStatsLegend();
}

// -------------------------------------------------------------
// SUPABASE SYNC ENGINE & SETTINGS
// -------------------------------------------------------------
let supabaseClient = null;
let isSupabaseConfigured = false;
let realtimeChannel = null;

function initSupabase() {
  const url = localStorage.getItem('carshare_supabase_url');
  const key = localStorage.getItem('carshare_supabase_key');
  const syncStatusEl = document.getElementById('syncStatus');
  
  if (url && key && typeof supabase !== 'undefined') {
    try {
      supabaseClient = supabase.createClient(url, key);
      isSupabaseConfigured = true;
      
      // Fetch initial bookings
      fetchSupabaseBookings();
      
      // Setup Realtime Sync
      setupRealtimeSubscription();
      
      // Update UI
      syncStatusEl.className = 'sync-status online';
      syncStatusEl.innerHTML = '<i class="ri-cloud-line"></i> <span>Synced</span>';
      syncStatusEl.title = 'Real-time database sync active. Click to edit settings.';
    } catch (err) {
      console.error('Failed to initialize Supabase:', err);
      isSupabaseConfigured = false;
      setOfflineUI();
    }
  } else {
    isSupabaseConfigured = false;
    setOfflineUI();
  }
}

function setOfflineUI() {
  const syncStatusEl = document.getElementById('syncStatus');
  syncStatusEl.className = 'sync-status offline';
  syncStatusEl.innerHTML = '<i class="ri-cloud-off-line"></i> <span>Offline</span>';
  syncStatusEl.title = 'Database is offline. Click to connect Supabase.';
}

async function fetchSupabaseBookings() {
  if (!isSupabaseConfigured || !supabaseClient) return;
  
  try {
    const { data, error } = await supabaseClient
      .from('bookings')
      .select('*');
      
    if (error) throw error;
    
    if (data) {
      state.bookings = data.map(b => ({
        id: b.id,
        user: b.user,
        car: b.car,
        date: b.date,
        allDay: b.all_day,
        startTime: b.start_time || '',
        endTime: b.end_time || '',
        purpose: b.purpose
      }));
      saveLocalBookings();
      renderApp();
    }
  } catch (err) {
    console.error('Error fetching bookings:', err);
    showToast('Could not fetch from database. Running offline.', 'warning');
  }
}

function setupRealtimeSubscription() {
  if (!isSupabaseConfigured || !supabaseClient) return;
  
  if (realtimeChannel) {
    realtimeChannel.unsubscribe();
  }
  
  realtimeChannel = supabaseClient
    .channel('postgres-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'bookings' },
      (payload) => {
        console.log('Realtime update received:', payload);
        fetchSupabaseBookings();
      }
    )
    .subscribe();
}

async function saveBookingToSupabase(booking) {
  if (!isSupabaseConfigured || !supabaseClient) return;
  
  try {
    const { error } = await supabaseClient
      .from('bookings')
      .upsert({
        id: booking.id,
        user: booking.user,
        car: booking.car,
        date: booking.date,
        all_day: booking.allDay,
        start_time: booking.startTime || null,
        end_time: booking.endTime || null,
        purpose: booking.purpose
      });
      
    if (error) throw error;
  } catch (err) {
    console.error('Supabase write error:', err);
    showToast('Failed to save to database. Stored locally.', 'warning');
  }
}

async function deleteBookingFromSupabase(id) {
  if (!isSupabaseConfigured || !supabaseClient) return;
  
  try {
    const { error } = await supabaseClient
      .from('bookings')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
  } catch (err) {
    console.error('Supabase delete error:', err);
    showToast('Failed to delete from database. Removed locally.', 'warning');
  }
}

// -------------------------------------------------------------
// SETTINGS MODAL CONTROLLERS (SUPABASE)
// -------------------------------------------------------------
function openSettingsModal() {
  const modal = document.getElementById('settingsModal');
  const disconnectBtn = document.getElementById('disconnectDbBtn');
  const statusEl = document.getElementById('settingsConnectionStatus');
  
  // Fill inputs with current values
  document.getElementById('supabaseUrl').value = localStorage.getItem('carshare_supabase_url') || '';
  document.getElementById('supabaseKey').value = localStorage.getItem('carshare_supabase_key') || '';
  
  if (isSupabaseConfigured) {
    disconnectBtn.classList.remove('hide');
    statusEl.innerHTML = 'Status: <span style="font-weight: 700; color: var(--color-success);">Connected (Real-time Sync Active)</span>';
  } else {
    disconnectBtn.classList.add('hide');
    statusEl.innerHTML = 'Status: <span style="font-weight: 700; color: var(--color-warning);">Offline (Local Only)</span>';
  }
  
  modal.classList.add('active');
}

function closeSettingsModal() {
  document.getElementById('settingsModal').classList.remove('active');
}

async function handleSettingsSubmit(event) {
  event.preventDefault();
  
  const url = document.getElementById('supabaseUrl').value.trim();
  const key = document.getElementById('supabaseKey').value.trim();
  
  if (!url || !key) {
    showToast('Please fill out all settings fields.', 'error');
    return;
  }
  
  // Save credentials
  localStorage.setItem('carshare_supabase_url', url);
  localStorage.setItem('carshare_supabase_key', key);
  
  showToast('Connecting to database...', 'warning');
  
  // Initialize connection
  initSupabase();
  
  if (isSupabaseConfigured) {
    // Try to perform a test query to check connection
    try {
      const { data, error } = await supabaseClient.from('bookings').select('id').limit(1);
      if (error) throw error;
      
      showToast('Connected and synced with Supabase!', 'success');
      closeSettingsModal();
      
      // Perform full sync
      fetchSupabaseBookings();
    } catch (err) {
      console.error('Supabase query validation failed:', err);
      showToast('Connection failed: Check if "bookings" table exists.', 'error');
      disconnectSupabase(false);
    }
  } else {
    showToast('Failed to initialize Supabase client.', 'error');
  }
}

function disconnectSupabase(showNotification = true) {
  localStorage.removeItem('carshare_supabase_url');
  localStorage.removeItem('carshare_supabase_key');
  
  if (realtimeChannel) {
    realtimeChannel.unsubscribe();
    realtimeChannel = null;
  }
  
  supabaseClient = null;
  isSupabaseConfigured = false;
  
  initSupabase();
  closeSettingsModal();
  
  if (showNotification) {
    showToast('Disconnected. Running in local mode.', 'success');
  }
}

// -------------------------------------------------------------
// STATE MUTATIONS & PROFILE
// -------------------------------------------------------------
function setActiveUser(name) {
  state.activeUser = name;
  localStorage.setItem('carshare_active_user', name);
  updateActiveUserHeader();
  closeProfileModal();
  showToast(`Welcome back, ${name}! 🚗`, 'success');
  
  // Set default check in modal form user selector
  const radio = document.querySelector(`input[name="bookingUser"][value="${name}"]`);
  if (radio) radio.checked = true;
  
  renderApp();
}

function updateActiveUserHeader() {
  const nameEl = document.querySelector('.active-profile-widget .profile-name');
  const avatarEl = document.getElementById('headerAvatar');
  
  if (state.activeUser) {
    nameEl.textContent = state.activeUser;
    avatarEl.textContent = state.activeUser.charAt(0);
    avatarEl.className = `profile-avatar avatar-${state.activeUser.toLowerCase()}`;
  }
}

function setCarFilter(car) {
  state.carFilter = car;
  
  // Update UI active states
  document.getElementById('carFilterAll').classList.toggle('active', car === 'all');
  document.getElementById('carFilterImpreza').classList.toggle('active', car === 'impreza');
  document.getElementById('carFilterOutback').classList.toggle('active', car === 'outback');
  
  renderApp();
}

function setViewMode(view) {
  state.viewMode = view;
  
  // Update view segments active states
  document.getElementById('viewMonth').classList.toggle('active', view === 'month');
  document.getElementById('viewWeek').classList.toggle('active', view === 'week');
  document.getElementById('viewAgenda').classList.toggle('active', view === 'agenda');
  
  // Show / Hide containers
  document.getElementById('monthViewContainer').classList.toggle('active', view === 'month');
  document.getElementById('weekViewContainer').classList.toggle('active', view === 'week');
  document.getElementById('agendaViewContainer').classList.toggle('active', view === 'agenda');
  
  renderApp();
}

// -------------------------------------------------------------
// CALENDAR NAVIGATION Math
// -------------------------------------------------------------
function setupDateControls() {
  document.getElementById('prevBtn').addEventListener('click', () => navigateCalendar(-1));
  document.getElementById('nextBtn').addEventListener('click', () => navigateCalendar(1));
  document.getElementById('todayBtn').addEventListener('click', () => {
    state.currentDate = new Date();
    renderApp();
  });
}

function navigateCalendar(direction) {
  if (state.viewMode === 'month') {
    // Navigate by month
    state.currentDate.setMonth(state.currentDate.getMonth() + direction);
  } else if (state.viewMode === 'week') {
    // Navigate by 7 days
    state.currentDate.setDate(state.currentDate.getDate() + (direction * 7));
  } else {
    // Agenda: just move by month to load dates
    state.currentDate.setMonth(state.currentDate.getMonth() + direction);
  }
  renderApp();
}

function updateDateTitle() {
  const titleEl = document.getElementById('currentDateTitle');
  const optionsMonth = { month: 'long', year: 'numeric' };
  
  if (state.viewMode === 'month' || state.viewMode === 'agenda') {
    titleEl.textContent = state.currentDate.toLocaleDateString('en-US', optionsMonth);
  } else if (state.viewMode === 'week') {
    // Show start and end day of week
    const startOfWeek = getStartOfWeek(state.currentDate);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    
    const startMonth = startOfWeek.toLocaleDateString('en-US', { month: 'short' });
    const endMonth = endOfWeek.toLocaleDateString('en-US', { month: 'short' });
    const startYear = startOfWeek.getFullYear();
    
    if (startMonth === endMonth) {
      titleEl.textContent = `${startMonth} ${startOfWeek.getDate()} – ${endOfWeek.getDate()}, ${startYear}`;
    } else {
      titleEl.textContent = `${startMonth} ${startOfWeek.getDate()} – ${endMonth} ${endOfWeek.getDate()}, ${startYear}`;
    }
  }
}

function getStartOfWeek(d) {
  const date = new Date(d);
  const day = date.getDay();
  const diff = date.getDate() - day; // adjust to sunday
  return new Date(date.setDate(diff));
}

// -------------------------------------------------------------
// BOOKING CORE LOGIC & COLLISION
// -------------------------------------------------------------
function checkCollision(newBooking) {
  // Returns colliding booking if found, otherwise null
  return state.bookings.find(b => {
    // Must be same car, same date, and not the booking we are currently editing
    if (b.car !== newBooking.car || b.date !== newBooking.date || b.id === newBooking.id) {
      return false;
    }
    
    // If either booking is all day, they definitely overlap
    if (b.allDay || newBooking.allDay) {
      return true;
    }
    
    // Check overlapping intervals
    // overlap: start1 < end2 AND start2 < end1
    const start1 = b.startTime;
    const end1 = b.endTime;
    const start2 = newBooking.startTime;
    const end2 = newBooking.endTime;
    
    return (start2 < end1) && (start1 < end2);
  });
}

function handleBookingSubmit(event) {
  event.preventDefault();
  
  const idInput = document.getElementById('editBookingId').value;
  const user = document.querySelector('input[name="bookingUser"]:checked').value;
  const car = document.querySelector('input[name="bookingCar"]:checked').value;
  const date = document.getElementById('bookingDate').value;
  const allDay = document.getElementById('bookingAllDay').checked;
  const startTime = document.getElementById('bookingStartTime').value;
  const endTime = document.getElementById('bookingEndTime').value;
  const purpose = document.getElementById('bookingPurpose').value.trim();
  
  if (!date || !purpose) {
    showToast('Please fill out all fields.', 'error');
    return;
  }
  
  // Validation: End Time must be after Start Time
  if (!allDay && startTime >= endTime) {
    showToast('End time must be later than start time.', 'error');
    return;
  }
  
  const bookingData = {
    id: idInput || 'b_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
    user,
    car,
    date,
    allDay,
    startTime: allDay ? '' : startTime,
    endTime: allDay ? '' : endTime,
    purpose
  };
  
  // Overlap Validation Check
  const collision = checkCollision(bookingData);
  if (collision) {
    const timeStr = collision.allDay ? 'All Day' : `${collision.startTime}–${collision.endTime}`;
    showToast(`Double Booking Warning! ${collision.user} has the ${collision.car} booked for ${timeStr}.`, 'error');
    return;
  }
  
  if (idInput) {
    // Edit existing booking
    const idx = state.bookings.findIndex(b => b.id === idInput);
    if (idx !== -1) {
      state.bookings[idx] = bookingData;
      showToast('Booking updated successfully!', 'success');
    }
  } else {
    // Create new booking
    state.bookings.push(bookingData);
    showToast('Car reserved successfully!', 'success');
  }
  
  saveLocalBookings();
  if (isSupabaseConfigured) {
    saveBookingToSupabase(bookingData);
  }
  closeBookingModal();
  renderApp();
}

function handleDeleteBooking(id) {
  const targetId = id || document.getElementById('editBookingId').value;
  if (!targetId) return;
  
  state.bookings = state.bookings.filter(b => b.id !== targetId);
  saveLocalBookings();
  if (isSupabaseConfigured) {
    deleteBookingFromSupabase(targetId);
  }
  
  closeBookingModal();
  closePopover();
  showToast('Booking deleted.', 'success');
  renderApp();
}

// -------------------------------------------------------------
// RENDER VIEWS
// -------------------------------------------------------------
function renderApp() {
  updateDateTitle();
  updateStatsLegend();
  
  if (state.viewMode === 'month') {
    renderMonthView();
  } else if (state.viewMode === 'week') {
    renderWeekView();
  } else if (state.viewMode === 'agenda') {
    renderAgendaView();
  }
}

// Filter helper
function getFilteredBookings() {
  return state.bookings.filter(b => {
    if (state.carFilter === 'all') return true;
    return b.car.toLowerCase() === state.carFilter;
  });
}

// 1. MONTH VIEW
function renderMonthView() {
  const grid = document.getElementById('monthDaysGrid');
  grid.innerHTML = '';
  
  const year = state.currentDate.getFullYear();
  const month = state.currentDate.getMonth();
  
  // First day of current month (0: Sunday, 1: Monday, etc)
  const firstDayIndex = new Date(year, month, 1).getDay();
  // Total days in current month
  const totalDays = new Date(year, month + 1, 0).getDate();
  
  // Days of previous month
  const prevMonthTotalDays = new Date(year, month, 0).getDate();
  
  const bookings = getFilteredBookings();
  const today = new Date();
  
  // We need 42 cells total (6 weeks * 7 days) to maintain layout height uniformity
  const totalCells = 42;
  
  for (let i = 0; i < totalCells; i++) {
    const cell = document.createElement('div');
    cell.className = 'day-cell';
    
    let cellDate;
    let isCurrentMonth = true;
    
    if (i < firstDayIndex) {
      // Previous Month padding days
      const dayNum = prevMonthTotalDays - firstDayIndex + i + 1;
      cell.classList.add('inactive');
      cellDate = new Date(year, month - 1, dayNum);
    } else if (i >= firstDayIndex + totalDays) {
      // Next Month padding days
      const dayNum = i - firstDayIndex - totalDays + 1;
      cell.classList.add('inactive');
      cellDate = new Date(year, month + 1, dayNum);
    } else {
      // Current Month days
      const dayNum = i - firstDayIndex + 1;
      cellDate = new Date(year, month, dayNum);
      
      // Is today?
      if (cellDate.getDate() === today.getDate() && 
          cellDate.getMonth() === today.getMonth() && 
          cellDate.getFullYear() === today.getFullYear()) {
        cell.classList.add('today');
      }
    }
    
    // Add date text label
    const dateLabel = document.createElement('span');
    dateLabel.className = 'day-number';
    dateLabel.textContent = cellDate.getDate();
    cell.appendChild(dateLabel);
    
    // Add bookings container inside cell
    const bookingsContainer = document.createElement('div');
    bookingsContainer.className = 'day-bookings-container';
    
    // Format YYYY-MM-DD
    const dateString = formatDateString(cellDate);
    
    // Click date to create a new booking for this day
    cell.addEventListener('click', (e) => {
      // Prevent modal opening when clicking directly on a booking card
      if (e.target.closest('.event-bar')) return;
      openBookingModal(true, { date: dateString });
    });
    
    // Filter bookings on this specific day
    const dayBookings = bookings.filter(b => b.date === dateString);
    // Sort day bookings chronologically (All day first, then by time)
    dayBookings.sort((a, b) => {
      if (a.allDay) return -1;
      if (b.allDay) return 1;
      return a.startTime.localeCompare(b.startTime);
    });
    
    // Render bookings bars (Limit to max 3, then show "More" link)
    const maxVisibleBookings = 3;
    dayBookings.forEach((b, index) => {
      if (index < maxVisibleBookings) {
        const bar = document.createElement('div');
        bar.className = `event-bar ${FAMILY[b.user]?.theme || ''}`;
        
        const carIcon = b.car === 'Impreza' ? 'ri-roadster-line' : 'ri-suv-line';
        const timeStr = b.allDay ? 'All day' : formatTimeShort(b.startTime);
        
        bar.innerHTML = `
          <i class="event-car-icon ${b.car.toLowerCase()} ${carIcon}"></i>
          <span style="font-weight: 800; margin-right: 2px;">${b.user}:</span>
          <span>${timeStr} – ${b.purpose}</span>
        `;
        
        bar.addEventListener('click', (e) => {
          e.stopPropagation();
          showBookingPopover(b, bar);
        });
        
        bookingsContainer.appendChild(bar);
      }
    });
    
    if (dayBookings.length > maxVisibleBookings) {
      const moreLink = document.createElement('div');
      moreLink.className = 'event-bar-more';
      moreLink.textContent = `+${dayBookings.length - maxVisibleBookings} more`;
      moreLink.addEventListener('click', (e) => {
        e.stopPropagation();
        setViewMode('agenda');
        state.currentDate = new Date(cellDate);
        renderApp();
      });
      bookingsContainer.appendChild(moreLink);
    }
    
    cell.appendChild(bookingsContainer);
    grid.appendChild(cell);
  }
}

// 2. WEEK VIEW
function renderWeekView() {
  const weekDaysHeaderGrid = document.getElementById('weekDaysHeaderGrid');
  const weekColumnsGrid = document.getElementById('weekColumnsGrid');
  const hourGutterGrid = document.getElementById('weekTimeHourCells');
  
  weekDaysHeaderGrid.innerHTML = '';
  weekColumnsGrid.innerHTML = '';
  hourGutterGrid.innerHTML = '';
  
  const startOfWeek = getStartOfWeek(state.currentDate);
  const bookings = getFilteredBookings();
  const today = new Date();
  
  // Set up hour labels (6:00 AM to 11:00 PM = 18 hours)
  const startHour = 6;
  const endHour = 23;
  const hoursCount = endHour - startHour + 1;
  
  for (let h = startHour; h <= endHour; h++) {
    const cell = document.createElement('div');
    cell.className = 'time-hour-cell';
    const ampm = h >= 12 ? 'PM' : 'AM';
    const displayHour = h % 12 === 0 ? 12 : h % 12;
    cell.textContent = `${displayHour} ${ampm}`;
    hourGutterGrid.appendChild(cell);
  }
  
  // Populate days of week columns
  for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
    const curDate = new Date(startOfWeek);
    curDate.setDate(startOfWeek.getDate() + dayIndex);
    
    const dateString = formatDateString(curDate);
    const isToday = curDate.getDate() === today.getDate() && 
                    curDate.getMonth() === today.getMonth() && 
                    curDate.getFullYear() === today.getFullYear();
                    
    // Render Day Column Header
    const headerCell = document.createElement('div');
    headerCell.className = `week-day-header-cell ${isToday ? 'today' : ''}`;
    
    const dayLabel = curDate.toLocaleDateString('en-US', { weekday: 'short' });
    
    headerCell.innerHTML = `
      <span class="week-day-name">${dayLabel}</span>
      <span class="week-day-number">${curDate.getDate()}</span>
    `;
    weekDaysHeaderGrid.appendChild(headerCell);
    
    // Render Day Column Body Grid
    const column = document.createElement('div');
    column.className = `week-column ${isToday ? 'today' : ''}`;
    column.style.height = `${hoursCount * 60}px`; // 60px per hour
    
    // Click column space to book a car for that specific day
    column.addEventListener('click', (e) => {
      if (e.target.closest('.week-event-card')) return;
      
      // Calculate start hour based on click position
      const rect = column.getBoundingClientRect();
      const clickY = e.clientY - rect.top;
      const clickedHour = Math.floor(clickY / 60) + startHour;
      
      const hourStr = String(clickedHour).padStart(2, '0');
      const nextHourStr = String(Math.min(clickedHour + 1, 23)).padStart(2, '0');
      
      openBookingModal(true, {
        date: dateString,
        startTime: `${hourStr}:00`,
        endTime: `${nextHourStr}:00`
      });
    });
    
    // Render events matching this column date
    const dayBookings = bookings.filter(b => b.date === dateString);
    
    dayBookings.forEach(b => {
      const card = document.createElement('div');
      card.className = `week-event-card ${FAMILY[b.user]?.theme || ''}`;
      
      // Absolute positioning calculations
      let topPercent, heightPercent;
      
      if (b.allDay) {
        // All day spans from 6am to 11pm in this layout view
        topPercent = 0;
        heightPercent = hoursCount * 60;
        card.style.opacity = '0.9';
        card.style.borderRadius = 'var(--border-radius-sm)';
      } else {
        // Calculate minutes from start of our display grid (6:00 AM)
        const [sh, sm] = b.startTime.split(':').map(Number);
        const [eh, em] = b.endTime.split(':').map(Number);
        
        const startMinutesGrid = (sh * 60 + sm) - (startHour * 60);
        const endMinutesGrid = (eh * 60 + em) - (startHour * 60);
        
        // Clamp to display bounds (6 AM to 11:59 PM)
        const gridHeightTotal = hoursCount * 60;
        
        const topPos = Math.max(0, startMinutesGrid); // 1px per min
        const heightPos = Math.min(gridHeightTotal - topPos, endMinutesGrid - topPos);
        
        // If event lies completely outside our visual hours grid (e.g. 1 AM to 4 AM)
        if (endMinutesGrid < 0 || startMinutesGrid > gridHeightTotal) {
          return; // skip rendering in week visual grid
        }
        
        topPercent = topPos;
        heightPercent = Math.max(25, heightPos); // min 25px height so details fit
      }
      
      card.style.top = `${topPercent}px`;
      card.style.height = `${heightPercent}px`;
      
      const carIcon = b.car === 'Impreza' ? 'ri-roadster-fill' : 'ri-suv-fill';
      const timeLabel = b.allDay ? 'All Day' : `${b.startTime} – ${b.endTime}`;
      
      card.innerHTML = `
        <div>
          <div class="week-event-title">${b.user}: ${b.purpose}</div>
          <div class="week-event-time"><i class="ri-time-line"></i> ${timeLabel}</div>
        </div>
        <div class="week-event-car-badge">
          <i class="${carIcon}"></i> ${b.car}
        </div>
      `;
      
      card.addEventListener('click', (e) => {
        e.stopPropagation();
        showBookingPopover(b, card);
      });
      
      column.appendChild(card);
    });
    
    weekColumnsGrid.appendChild(column);
  }
}

// 3. AGENDA VIEW
function renderAgendaView() {
  const agendaList = document.getElementById('agendaList');
  agendaList.innerHTML = '';
  
  const bookings = getFilteredBookings();
  
  // Sort all bookings chronologically
  bookings.sort((a, b) => {
    if (a.date !== b.date) {
      return a.date.localeCompare(b.date);
    }
    if (a.allDay) return -1;
    if (b.allDay) return 1;
    return a.startTime.localeCompare(b.startTime);
  });
  
  // Filter for future bookings from today onwards
  const todayStr = formatDateString(new Date());
  const activeBookings = bookings.filter(b => b.date >= todayStr);
  
  if (activeBookings.length === 0) {
    agendaList.innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--text-muted);">
        <i class="ri-calendar-todo-line" style="font-size: 48px; display: block; margin-bottom: 12px; color: var(--text-light)"></i>
        <p style="font-weight: 600;">No upcoming bookings scheduled.</p>
        <p style="font-size: 13px; margin-top: 4px;">Click the floating + button to reserve a car!</p>
      </div>
    `;
    return;
  }
  
  // Group bookings by date
  const groups = {};
  activeBookings.forEach(b => {
    if (!groups[b.date]) {
      groups[b.date] = [];
    }
    groups[b.date].push(b);
  });
  
  // Render groups
  Object.keys(groups).forEach(dateStr => {
    const groupContainer = document.createElement('div');
    groupContainer.className = 'agenda-day-group';
    
    const parsedDate = new Date(dateStr + 'T00:00:00'); // Prevent timezone shift
    const headerTitle = parsedDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    
    const header = document.createElement('div');
    header.className = 'agenda-date-header';
    header.textContent = headerTitle;
    groupContainer.appendChild(header);
    
    groups[dateStr].forEach(b => {
      const card = document.createElement('div');
      card.className = 'agenda-card';
      
      const avatarLetter = b.user.charAt(0);
      const userTheme = b.user.toLowerCase();
      
      const carIcon = b.car === 'Impreza' ? 'ri-roadster-fill' : 'ri-suv-fill';
      const timeStr = b.allDay ? 'All Day' : `${formatTime12(b.startTime)} – ${formatTime12(b.endTime)}`;
      
      card.innerHTML = `
        <div class="agenda-card-left">
          <div class="agenda-user-avatar ${userTheme}">${avatarLetter}</div>
          <div class="agenda-card-info">
            <span class="agenda-purpose">${b.purpose}</span>
            <span class="agenda-subtext">
              <span class="agenda-car-tag ${b.car.toLowerCase()}"><i class="${carIcon}"></i> ${b.car}</span>
              <span><i class="ri-time-line"></i> ${timeStr}</span>
            </span>
          </div>
        </div>
        <div class="agenda-card-right">
          <button class="btn-icon" onclick="openBookingModal(true, {editId: '${b.id}'})" title="Edit"><i class="ri-edit-line"></i></button>
          <button class="btn-icon" onclick="handleDeleteBooking('${b.id}')" title="Delete" style="color: var(--color-danger)"><i class="ri-delete-bin-line"></i></button>
        </div>
      `;
      groupContainer.appendChild(card);
    });
    
    agendaList.appendChild(groupContainer);
  });
}

// -------------------------------------------------------------
// STATS / FAMILY DIRECTORY LEGEND UPDATER
// -------------------------------------------------------------
function updateStatsLegend() {
  const counts = { Mom: 0, Dad: 0, Violet: 0, Noah: 0 };
  
  state.bookings.forEach(b => {
    if (counts[b.user] !== undefined) {
      counts[b.user]++;
    }
  });
  
  Object.keys(counts).forEach(user => {
    const el = document.getElementById(`stats-${user}`);
    if (el) {
      el.textContent = `${counts[user]} usage${counts[user] !== 1 ? 's' : ''}`;
    }
  });
}

// -------------------------------------------------------------
// MODALS CONTROLLERS
// -------------------------------------------------------------
function openBookingModal(isEdit = false, options = {}) {
  const modal = document.getElementById('bookingModal');
  const deleteBtn = document.getElementById('deleteBookingBtn');
  const modalTitle = document.getElementById('modalTitle');
  const saveBtn = document.getElementById('saveBookingBtn');
  
  document.getElementById('bookingForm').reset();
  document.getElementById('editBookingId').value = '';
  
  // Set default active user checked
  if (state.activeUser) {
    const activeRadio = document.querySelector(`input[name="bookingUser"][value="${state.activeUser}"]`);
    if (activeRadio) activeRadio.checked = true;
  }
  
  // If editing an existing booking
  if (options.editId) {
    const booking = state.bookings.find(b => b.id === options.editId);
    if (booking) {
      modalTitle.textContent = 'Edit Reservation';
      saveBtn.textContent = 'Save Changes';
      deleteBtn.classList.remove('hide');
      
      document.getElementById('editBookingId').value = booking.id;
      
      const userRadio = document.querySelector(`input[name="bookingUser"][value="${booking.user}"]`);
      if (userRadio) userRadio.checked = true;
      
      const carRadio = document.querySelector(`input[name="bookingCar"][value="${booking.car}"]`);
      if (carRadio) carRadio.checked = true;
      
      document.getElementById('bookingDate').value = booking.date;
      document.getElementById('bookingAllDay').checked = booking.allDay;
      toggleAllDay(booking.allDay);
      
      if (!booking.allDay) {
        document.getElementById('bookingStartTime').value = booking.startTime;
        document.getElementById('bookingEndTime').value = booking.endTime;
      }
      
      document.getElementById('bookingPurpose').value = booking.purpose;
    }
  } else {
    // Creating fresh booking
    modalTitle.textContent = 'Book a Car';
    saveBtn.textContent = 'Reserve Car';
    deleteBtn.classList.add('hide');
    
    // Set custom date from date cell double-click if passed
    const dateInput = document.getElementById('bookingDate');
    if (options.date) {
      dateInput.value = options.date;
    } else {
      dateInput.value = formatDateString(new Date());
    }
    
    // Set times if passed
    if (options.startTime && options.endTime) {
      document.getElementById('bookingStartTime').value = options.startTime;
      document.getElementById('bookingEndTime').value = options.endTime;
      document.getElementById('bookingAllDay').checked = false;
      toggleAllDay(false);
    } else {
      // Default to 1 hour window from closest upcoming hour slot
      const nextHour = new Date();
      nextHour.setHours(nextHour.getHours() + 1);
      nextHour.setMinutes(0);
      const nextHourPlus = new Date(nextHour);
      nextHourPlus.setHours(nextHourPlus.getHours() + 1);
      
      const padHour = (h) => String(h).padStart(2, '0');
      document.getElementById('bookingStartTime').value = `${padHour(nextHour.getHours())}:00`;
      document.getElementById('bookingEndTime').value = `${padHour(nextHourPlus.getHours())}:00`;
      document.getElementById('bookingAllDay').checked = false;
      toggleAllDay(false);
    }
  }
  
  modal.classList.add('active');
  closePopover();
}

function closeBookingModal() {
  const modal = document.getElementById('bookingModal');
  modal.classList.remove('active');
}

function toggleAllDay(checked) {
  const timeFieldsRow = document.getElementById('timeFieldsRow');
  if (checked) {
    timeFieldsRow.style.opacity = '0.4';
    timeFieldsRow.style.pointerEvents = 'none';
    document.getElementById('bookingStartTime').removeAttribute('required');
    document.getElementById('bookingEndTime').removeAttribute('required');
  } else {
    timeFieldsRow.style.opacity = '1';
    timeFieldsRow.style.pointerEvents = 'auto';
    document.getElementById('bookingStartTime').setAttribute('required', 'required');
    document.getElementById('bookingEndTime').setAttribute('required', 'required');
  }
}

function quickFillPurpose(text) {
  const purposeInput = document.getElementById('bookingPurpose');
  purposeInput.value = text;
  purposeInput.focus();
  
  // Soft scaling visual confirmation on input
  purposeInput.style.transform = 'scale(1.02)';
  setTimeout(() => {
    purposeInput.style.transform = 'scale(1)';
  }, 150);
}

// PROFILE SELECTION MODAL
function openProfileModal(allowClose = true) {
  const modal = document.getElementById('profileModal');
  const closeBtn = modal.querySelector('.modal-close-btn');
  
  if (allowClose) {
    closeBtn.classList.remove('hide');
    modal.onclick = (e) => {
      if (e.target === modal) closeProfileModal();
    };
  } else {
    closeBtn.classList.add('hide');
    modal.onclick = null; // Prevent closing via backdrop
  }
  
  modal.classList.add('active');
}

function closeProfileModal() {
  const modal = document.getElementById('profileModal');
  modal.classList.remove('active');
}

// -------------------------------------------------------------
// POPOVER CONTROLLERS (MONTH & WEEK VIEWS EVENT CLIKS)
// -------------------------------------------------------------
function showBookingPopover(booking, element) {
  state.selectedBooking = booking;
  const popover = document.getElementById('bookingPopover');
  
  // Fill details
  const userBadge = document.getElementById('popoverUser');
  userBadge.textContent = booking.user;
  userBadge.className = `popover-user-badge ${booking.user.toLowerCase()}`;
  
  document.getElementById('popoverPurpose').textContent = booking.purpose;
  document.getElementById('popoverCar').textContent = booking.car;
  
  const formattedDate = new Date(booking.date + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric'
  });
  const timeDetails = booking.allDay ? 'All Day' : `${formatTime12(booking.startTime)} – ${formatTime12(booking.endTime)}`;
  document.getElementById('popoverTime').textContent = `${formattedDate}, ${timeDetails}`;
  
  // Wire footer buttons
  const editBtn = document.getElementById('popoverEditBtn');
  const deleteBtn = document.getElementById('popoverDeleteBtn');
  
  editBtn.onclick = () => {
    openBookingModal(true, { editId: booking.id });
    closePopover();
  };
  
  deleteBtn.onclick = () => {
    if (confirm('Are you sure you want to delete this booking?')) {
      handleDeleteBooking(booking.id);
    }
  };
  
  // Absolute positioning popover relative to event elements
  popover.classList.remove('hide');
  
  const rect = element.getBoundingClientRect();
  const popoverRect = popover.getBoundingClientRect();
  
  // Place popover above or below the element depending on screen height
  let top = rect.top + window.scrollY - popoverRect.height - 10;
  let left = rect.left + window.scrollX + (rect.width / 2) - (popoverRect.width / 2);
  
  // Boundary check
  if (top < 80) {
    // Show below
    top = rect.bottom + window.scrollY + 10;
    popover.setAttribute('data-popper-placement', 'bottom');
  } else {
    popover.setAttribute('data-popper-placement', 'top');
  }
  
  // Left boundaries check
  if (left < 10) left = 10;
  if (left + popoverRect.width > window.innerWidth - 10) {
    left = window.innerWidth - popoverRect.width - 10;
  }
  
  popover.style.top = `${top}px`;
  popover.style.left = `${left}px`;
  
  // Add global click listener to close popover when clicking outside
  setTimeout(() => {
    document.addEventListener('click', closePopoverOnClickOutside);
  }, 100);
}

function closePopover() {
  const popover = document.getElementById('bookingPopover');
  popover.classList.add('hide');
  state.selectedBooking = null;
  document.removeEventListener('click', closePopoverOnClickOutside);
}

function closePopoverOnClickOutside(e) {
  const popover = document.getElementById('bookingPopover');
  if (!popover.contains(e.target)) {
    closePopover();
  }
}

// -------------------------------------------------------------
// GENERAL UTILITIES & PLUGINS
// -------------------------------------------------------------
function formatDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTimeShort(timeStr) {
  // Converts "14:30" to "2:30p" or "09:00" to "9a"
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'p' : 'a';
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  const minutes = m === 0 ? '' : `:${String(m).padStart(2, '0')}`;
  return `${displayHour}${minutes}${ampm}`;
}

function formatTime12(timeStr) {
  // Converts "14:30" to "2:30 PM"
  const [h, m] = timeStr.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${displayHour}:${String(m).padStart(2, '0')} ${ampm}`;
}

// Toast Center
function showToast(message, type = 'success') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  let icon = 'ri-checkbox-circle-line';
  if (type === 'error') icon = 'ri-error-warning-line';
  if (type === 'warning') icon = 'ri-alert-line';
  
  toast.innerHTML = `<i class="${icon}"></i> ${message}`;
  container.appendChild(toast);
  
  // Remove element after animations finish
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

// -------------------------------------------------------------
// BEAUTIFUL SEED MOCK DATA
// -------------------------------------------------------------
function getMockBookings() {
  const base = new Date();
  
  // helper to get relative date strings
  const relDate = (offsetDays) => {
    const d = new Date(base);
    d.setDate(base.getDate() + offsetDays);
    return formatDateString(d);
  };
  
  return [
    {
      id: 'mock_1',
      user: 'Mom',
      car: 'Outback',
      date: relDate(-1),
      allDay: false,
      startTime: '09:00',
      endTime: '12:00',
      purpose: 'Costco Shopping'
    },
    {
      id: 'mock_2',
      user: 'Noah',
      car: 'Impreza',
      date: relDate(0),
      allDay: false,
      startTime: '16:00',
      endTime: '19:30',
      purpose: 'Reffing Soccer Games'
    },
    {
      id: 'mock_3',
      user: 'Violet',
      car: 'Impreza',
      date: relDate(1),
      allDay: false,
      startTime: '18:00',
      endTime: '21:00',
      purpose: 'Friends Hangout'
    },
    {
      id: 'mock_4',
      user: 'Dad',
      car: 'Outback',
      date: relDate(2),
      allDay: true,
      startTime: '',
      endTime: '',
      purpose: "Lisa's Birthday Dinner Setup"
    },
    {
      id: 'mock_5',
      user: 'Noah',
      car: 'Impreza',
      date: relDate(3),
      allDay: false,
      startTime: '12:00',
      endTime: '13:30',
      purpose: 'IN-N-OUT with friends'
    }
  ];
}
