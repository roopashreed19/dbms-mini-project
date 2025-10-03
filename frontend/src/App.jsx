import React, { useState, useEffect, createContext, useContext, useCallback } from 'react';
import './App.css'; 

// --- Configuration ---
const API_URL = 'http://localhost:3000';

// --- API Service to talk to Backend ---

// Helper to handle API responses and errors robustly
const handleApiResponse = async (res) => {
    if (!res.ok) {
        let error;
        try {
            // Try to parse the error response as JSON, which is the expected format
            const errorData = await res.json();
            error = new Error(errorData.error || `Server responded with status: ${res.status}`);
        } catch (jsonError) {
            // If that fails, the response was likely plain text (like "Server error...")
            const errorText = await res.text();
            error = new Error(errorText || `Server responded with status: ${res.status}`);
        }
        throw error;
    }
    // If response is OK (status 200-299), it should be valid JSON
    return res.json();
};

const apiService = {
  getAuthHeaders: (token) => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  }),

  getEvents: async () => {
    const res = await fetch(`${API_URL}/events`);
    return handleApiResponse(res);
  },

  login: async (email, password) => {
    const res = await fetch(`${API_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    return handleApiResponse(res);
  },
  
  register: async (userData) => {
    const res = await fetch(`${API_URL}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData)
    });
    return handleApiResponse(res);
  },

  createEvent: async (eventData, token) => {
    const res = await fetch(`${API_URL}/events`, {
      method: 'POST',
      headers: apiService.getAuthHeaders(token),
      body: JSON.stringify(eventData),
    });
    return handleApiResponse(res);
  },

  getEventDetails: async (eventId) => {
    const res = await fetch(`${API_URL}/events/${eventId}`);
    return handleApiResponse(res);
  },

  registerForEvent: async (eventId, token) => {
    const res = await fetch(`${API_URL}/events/${eventId}/register`, {
      method: 'POST',
      headers: apiService.getAuthHeaders(token),
    });
    return handleApiResponse(res);
  },

  assignRole: async (eventId, userEmail, role, token) => {
    const res = await fetch(`${API_URL}/events/${eventId}/assign-role`, {
        method: 'POST',
        headers: apiService.getAuthHeaders(token),
        body: JSON.stringify({ userEmail, role })
    });
    return handleApiResponse(res);
  }
};

// --- Authentication Context ---
const AuthContext = createContext(null);

const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState(null);

  const decodeToken = useCallback((tokenToDecode) => {
    try {
      const payload = JSON.parse(atob(tokenToDecode.split('.')[1]));
      // Check if token is expired
      if (payload.exp * 1000 < Date.now()) {
        throw new Error("Token expired");
      }
      setUser({ id: payload.userId, firstname: payload.firstname, email: payload.email });
    } catch (e) {
      console.error("Token validation failed:", e.message);
      setUser(null);
      setToken(null);
      localStorage.removeItem('token');
    }
  }, []);
  
  useEffect(() => {
    if (token) {
      decodeToken(token);
      localStorage.setItem('token', token);
    } else {
      setUser(null);
      localStorage.removeItem('token');
    }
  }, [token, decodeToken]);

  const login = (data) => setToken(data.token);
  const logout = () => setToken(null);

  const value = { user, token, isLoggedIn: !!user, login, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

const useAuth = () => useContext(AuthContext);

// --- Reusable UI Components ---

const Button = ({ children, onClick, type = "button", variant = "primary", disabled = false }) => {
  const className = `btn btn-${variant}`;
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={className}>
      {children}
    </button>
  );
};

const Modal = ({ children, isOpen, onClose }) => {
  if (!isOpen) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()}>
        <button onClick={onClose} className="modal-close-btn">&times;</button>
        {children}
      </div>
    </div>
  );
};

// --- Page & Feature Components ---

const Header = ({ setView }) => {
  const { isLoggedIn, user, logout } = useAuth();
  return (
    <header className="header">
      <nav className="container header-nav">
        <div className="logo" onClick={() => setView({ name: 'home' })}>
          Evently
        </div>
        <div className="nav-links">
          {isLoggedIn ? (
            <>
              <span className="welcome-text">Welcome, {user.firstname}!</span>
              <Button onClick={() => setView({ name: 'createEvent' })}>Create Event</Button>
              <Button onClick={logout} variant="secondary">Logout</Button>
            </>
          ) : (
            <>
              <button onClick={() => setView({ name: 'login' })} className="nav-link">Login</button>
              <Button onClick={() => setView({ name: 'register' })}>Register</Button>
            </>
          )}
        </div>
      </nav>
    </header>
  );
};

const HeroSection = () => (
    <div className="hero">
        <h1>Discover Your Next Experience</h1>
        <p>Join, create, and manage events seamlessly. Your ultimate platform for unforgettable moments.</p>
        <Button onClick={() => document.getElementById('event-grid')?.scrollIntoView({ behavior: 'smooth' })}>Explore Events</Button>
    </div>
);

const EventCard = ({ event, setView }) => {
    const placeholderImageUrl = `https://placehold.co/600x400/e0e7ff/4f46e5?text=${encodeURIComponent(event.eventname)}&font=lato`;
    return (
        <div 
            className="event-card"
            onClick={() => setView({ name: 'eventDetail', id: event.eventid })}
        >
            <img className="event-card-image" src={event.cover_image_url || placeholderImageUrl} alt={event.eventname} />
            <div className="event-card-content">
                <h3>{event.eventname}</h3>
                <div className="event-card-info">
                   <span className="icon">🗓️</span>
                   <span>{new Date(event.startdate).toLocaleDateString('en-IN', { month: 'long', day: 'numeric', year: 'numeric' })}</span>
                </div>
                 <div className="event-card-info">
                    <span className="icon">📍</span>
                    <span>{event.venuename || 'Online'}</span>
                </div>
                <p className="event-card-description">{event.description || 'No description available.'}</p>
            </div>
        </div>
    );
};

const EventList = ({ setView }) => {
  const [events, setEvents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setIsLoading(true);
    apiService.getEvents()
      .then(setEvents)
      .catch(err => console.error(err))
      .finally(() => setIsLoading(false));
  }, []);

  if (isLoading) return <div className="loading-text">Loading events...</div>;

  return (
    <div id="event-grid" className="event-list">
      {events.map(event => <EventCard key={event.eventid} event={event} setView={setView} />)}
    </div>
  );
};

const AuthForm = ({ isLogin, setView }) => {
    const [formData, setFormData] = useState({ firstname: '', lastname: '', email: '', password: '' });
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const { login } = useAuth();

    const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setIsLoading(true);
        try {
            if (isLogin) {
                const data = await apiService.login(formData.email, formData.password);
                login(data);
                setView({ name: 'home' });
            } else {
                await apiService.register(formData);
                alert('Registration successful! Please log in.');
                setView({ name: 'login' });
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };
    
    return(
        <Modal isOpen={true} onClose={() => setView({ name: 'home' })}>
            <h2 className="form-title">{isLogin ? 'Welcome Back!' : 'Create Your Account'}</h2>
            {error && <p className="form-error">{error}</p>}
            <form onSubmit={handleSubmit} className="form">
                {!isLogin && (
                    <>
                        <input name="firstname" type="text" placeholder="First Name" onChange={handleChange} required className="form-input"/>
                        <input name="lastname" type="text" placeholder="Last Name" onChange={handleChange} className="form-input"/>
                    </>
                )}
                <input name="email" type="email" placeholder="Email Address" onChange={handleChange} required className="form-input"/>
                <input name="password" type="password" placeholder="Password" onChange={handleChange} required className="form-input"/>
                <Button type="submit" disabled={isLoading} className="w-full">
                    {isLoading ? 'Processing...' : (isLogin ? 'Log In' : 'Register')}
                </Button>
            </form>
        </Modal>
    );
};

const CreateEventForm = ({ setView }) => {
    const [formData, setFormData] = useState({ eventname: '', description: '', startdate: '' });
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const { token } = useAuth();

    const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setIsLoading(true);
        try {
            const eventData = { ...formData, startdate: new Date(formData.startdate).toISOString() };
            await apiService.createEvent(eventData, token);
            alert('Event created successfully!');
            window.location.reload(); // Easiest way to refresh the event list
        } catch (err) {
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    return(
        <Modal isOpen={true} onClose={() => setView({ name: 'home' })}>
             <h2 className="form-title">Create a New Event</h2>
             {error && <p className="form-error">{error}</p>}
             <form onSubmit={handleSubmit} className="form">
                <input name="eventname" type="text" placeholder="Event Name" onChange={handleChange} required className="form-input"/>
                <input name="startdate" type="datetime-local" onChange={handleChange} required className="form-input"/>
                <textarea name="description" placeholder="Event Description" onChange={handleChange} className="form-input form-textarea"/>
                <Button type="submit" disabled={isLoading}>
                    {isLoading ? 'Creating...' : 'Create Event'}
                </Button>
            </form>
        </Modal>
    );
};


const EventDetail = ({ eventId, setView }) => {
    const [event, setEvent] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState('');
    const [assignEmail, setAssignEmail] = useState('');
    const [assignRole, setAssignRole] = useState('Judge');
    const { user, token, isLoggedIn } = useAuth();

    useEffect(() => {
        apiService.getEventDetails(eventId)
            .then(setEvent)
            .catch(err => setError(err.message))
            .finally(() => setIsLoading(false));
    }, [eventId]);

    const handleRegister = async () => {
        try {
            const result = await apiService.registerForEvent(eventId, token);
            alert(result.message);
            setView({ name: 'home' });
        } catch (err) {
            alert(`Error: ${err.message}`);
        }
    };

    const handleAssignRole = async (e) => {
        e.preventDefault();
        try {
            const result = await apiService.assignRole(eventId, assignEmail, assignRole, token);
            alert(result.message);
            setAssignEmail('');
        } catch (err) {
            alert(`Error: ${err.message}`);
        }
    };

    if (isLoading) return <Modal isOpen={true} onClose={() => setView({ name: 'home' })}><div className="loading-text">Loading Event...</div></Modal>;
    if (error) return <Modal isOpen={true} onClose={() => setView({ name: 'home' })}><p className="form-error">{error}</p></Modal>;
    if (!event) return null;

    const isOrganizer = user && user.id === event.userid;

    return (
        <Modal isOpen={true} onClose={() => setView({ name: 'home' })}>
            <h2 className="form-title">{event.eventname}</h2>
            <p style={{ color: 'var(--text-secondary)', textAlign: 'center', marginTop: '-1rem', marginBottom: '1rem' }}>
                🗓️ {new Date(event.startdate).toLocaleString('en-IN', { dateStyle: 'full', timeStyle: 'short' })}
            </p>
            <p>{event.description || 'No description provided.'}</p>
            <hr style={{ margin: '1.5rem 0', border: 'none', borderTop: '1px solid var(--border-color)' }} />
            
            {isLoggedIn ? (
                isOrganizer ? (
                    <div>
                        <h3 style={{ marginTop: 0 }}>Organizer Admin Panel</h3>
                        <form onSubmit={handleAssignRole} className="form">
                            <p>Assign a role to a user for this event.</p>
                            <input 
                                type="email" 
                                placeholder="User's Email Address" 
                                value={assignEmail}
                                onChange={(e) => setAssignEmail(e.target.value)}
                                required
                                className="form-input"
                            />
                            <select 
                                value={assignRole}
                                onChange={(e) => setAssignRole(e.target.value)}
                                className="form-input"
                            >
                                <option value="Judge">Judge</option>
                                <option value="Participant">Participant</option>
                            </select>
                            <Button type="submit">Assign Role</Button>
                        </form>
                    </div>
                ) : (
                    <Button onClick={handleRegister}>Register as Participant</Button>
                )
            ) : (
                <p>Please log in to register for this event.</p>
            )}
        </Modal>
    );
};

// --- Main App Component ---
function App() {
  const [view, setView] = useState({ name: 'home', id: null }); 

  const renderModal = () => {
    switch (view.name) {
      case 'login':
        return <AuthForm isLogin={true} setView={setView} />;
      case 'register':
        return <AuthForm isLogin={false} setView={setView} />;
      case 'createEvent':
        return <CreateEventForm setView={setView} />;
      case 'eventDetail':
        return <EventDetail eventId={view.id} setView={setView} />;
      default:
        return null;
    }
  };

  return (
    <div className="app">
      <Header setView={setView} />
      <main className="container app-main">
        <HeroSection />
        <h2 className="events-title" id="event-grid">Upcoming Events</h2>
        <EventList setView={setView} />
      </main>
      {renderModal()}
    </div>
  );
}

// Final export with the AuthProvider wrapping the App
export default function AppWrapper() {
  return (
    <AuthProvider>
      <App />
    </AuthProvider>
  );
}