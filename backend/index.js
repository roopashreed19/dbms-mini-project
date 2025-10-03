const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const cors = require('cors');

require('dotenv').config();

const app = express();
const port = 3000;

app.use(express.json());
app.use(cors());

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_DATABASE,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});


const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (token == null) {
        return res.sendStatus(401);
    }

    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) {
            return res.sendStatus(403);
        }
        req.user = user;
        next();
    });
};

const authorizeRole = (allowedRoles) => {
    return async (req, res, next) => {
        const { userId } = req.user;
        const eventId = req.params.eventId || req.params.id;

        if (!eventId) {
            return res.status(400).json({ error: 'Event ID is required for authorization.' });
        }

        try {
            const client = await pool.connect();
            const roleQuery = 'SELECT role FROM event_roles WHERE user_id = $1 AND event_id = $2';
            const result = await client.query(roleQuery, [userId, eventId]);
            client.release();

            if (result.rows.length === 0) {
                return res.status(403).json({ error: 'Forbidden: You are not associated with this event.' });
            }

            const userRole = result.rows[0].role;
            if (allowedRoles.includes(userRole)) {
                next(); // User has the required role, proceed
            } else {
                return res.status(403).json({ error: `Forbidden: This action requires one of the following roles: ${allowedRoles.join(', ')}.` });
            }
        } catch (err) {
            console.error(err);
            res.status(500).send('Server error during authorization.');
        }
    };
};




app.post('/register', async (req, res) => {
    const { firstname, lastname, email, password } = req.body;

    if (!email || !password || !firstname) {
        return res.status(400).json({ error: 'First name, email, and password are required' });
    }
    try {
        const saltRounds = 10;
        const hashedPassword = await bcrypt.hash(password, saltRounds);

        const client = await pool.connect();
        const query = 'INSERT INTO users(firstname, lastname, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING user_id, email';
        const values = [firstname, lastname, email, hashedPassword];

        const result = await client.query(query, values);
        client.release();
        res.status(201).json(result.rows[0]);
    } catch (err) {
        if (err.code === '23505') {
            return res.status(409).json({ error: 'This email address is already registered.' });
        }
        console.error(err);
        res.status(500).send('Server error during registration.');
    }
});

app.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
    }
    try {
        const client = await pool.connect();
        const query = 'SELECT * FROM users WHERE email = $1';
        const result = await client.query(query, [email]);
        client.release();

        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials.' });
        }
        const user = result.rows[0];
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ error: 'Invalid credentials.' });
        }
        
        const payload = {
            userId: user.user_id,
            email: user.email,
            firstname: user.firstname
        };
        const token = jwt.sign(
            payload,
            process.env.JWT_SECRET,
            { expiresIn: '1h' }
        );
        res.status(200).json({
            message: 'Login successful!',
            token: token
        });

    } catch (err) {
        console.error(err);
        res.status(500).send('Server error during login.');
    }
});




app.get('/events', async (req, res) => {
    try {
        const client = await pool.connect();
        const result = await client.query('SELECT * FROM events');
        res.json(result.rows);
        client.release();
    } catch (err) {
        console.error('Error executing query', err.stack);
        res.status(500).send('Error fetching data from the database');
    }
});

app.get('/events/:id', async (req, res) => {
    const { id } = req.params;

    try {
        const client = await pool.connect();
        const query = 'SELECT * FROM events WHERE eventid = $1';
        const result = await client.query(query, [id]);
        client.release();

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Event not found.' });
        }

        res.json(result.rows[0]);

    } catch (err) {
        console.error('Error executing query', err.stack);
        res.status(500).send('Error fetching data from the database');
    }
});

app.post('/events', authenticateToken, async (req, res) => {
    const { userId, firstname } = req.user;
    const { eventname, description, venuename, venueaddress, startdate, enddate, coverimageurl } = req.body;
    
    if (!eventname || !startdate) {
        return res.status(400).json({ error: 'Event name and start date are required.' });
    }
    try {
        const client = await pool.connect();
        const query = `
            INSERT INTO events(EventName, Description, VenueName, VenueAddress, StartDate, EndDate, cover_image_url, UserID)
            VALUES($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *`;
        const values = [eventname, description, venuename, venueaddress, startdate, enddate, coverimageurl, userId];
        const result = await client.query(query, values);
        
        const eventId = result.rows[0].eventid;
        await client.query(
            'INSERT INTO event_roles (role, user_id, event_id) VALUES ($1, $2, $3)',
            ['Organizer', userId, eventId]
        );
        
        client.release();

        res.status(201).json({
            message: `Event created successfully by ${firstname}! You have been registered as the Organizer.`,
            event: result.rows[0]
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server error while creating the event.');
    }
});

app.put('/events/:id', 
    authenticateToken, 
    authorizeRole(['Organizer']), 
    async (req, res) => {
        const { id } = req.params;
        const { eventname, description, venuename, venueaddress, startdate, enddate, coverimageurl } = req.body;

        try {
            const client = await pool.connect();
            const updateQuery = `
                UPDATE events 
                SET eventname = $1, description = $2, venuename = $3, venueaddress = $4, startdate = $5, enddate = $6, cover_image_url = $7
                WHERE eventid = $8
                RETURNING *`;
            
            const values = [eventname, description, venuename, venueaddress, startdate, enddate, coverimageurl, id];

            const result = await client.query(updateQuery, values);
            client.release();

            if (result.rows.length === 0) {
                 return res.status(404).json({ error: 'Event not found or you are not the organizer.' });
            }

            res.status(200).json({
                message: 'Event updated successfully!',
                event: result.rows[0]
            });

        } catch (err) {
            console.error(err);
            res.status(500).send('Server error while updating event.');
        }
    }
);

app.delete('/events/:id', 
    authenticateToken, 
    authorizeRole(['Organizer']), 
    async (req, res) => {
        const { id } = req.params;

        try {
            const client = await pool.connect();
            const result = await client.query('DELETE FROM events WHERE eventid = $1', [id]);
            client.release();

            if (result.rowCount === 0) {
                 return res.status(404).json({ error: 'Event not found or you are not the organizer.' });
            }

            res.status(200).json({ message: 'Event deleted successfully.' });

        } catch (err) {
            console.error(err);
            res.status(500).send('Server error while deleting the event.');
        }
    }
);



app.post('/events/:eventId/assign-role', 
    authenticateToken, 
    authorizeRole(['Organizer']),
    async (req, res) => {
        const { eventId } = req.params;
        const { userEmail, role } = req.body;

        if (!userEmail || !role) {
            return res.status(400).json({ error: 'userEmail and role are required.' });
        }

        try {
            const client = await pool.connect();
            const userResult = await client.query('SELECT user_id FROM users WHERE email = $1', [userEmail]);
            
            if (userResult.rows.length === 0) {
                client.release();
                return res.status(404).json({ error: 'User with that email not found.' });
            }
            const targetUserId = userResult.rows[0].user_id;

            const insertQuery = `
                INSERT INTO event_roles (user_id, event_id, role)
                VALUES ($1, $2, $3)
                ON CONFLICT (user_id, event_id) DO UPDATE SET role = $3
                RETURNING *`;
            
            const result = await client.query(insertQuery, [targetUserId, eventId, role]);
            client.release();

            res.status(200).json({
                message: `Successfully assigned role '${role}' to user ${userEmail} for event ${eventId}.`,
                assignment: result.rows[0]
            });
        } catch(err) {
            console.error(err);
            res.status(500).send('Server error while assigning role.');
        }
    }
);

app.post('/events/:id/register', authenticateToken, async (req, res) => {
    const eventId = req.params.id;
    const { userId } = req.user;

    try {
        const client = await pool.connect();
        const existingRole = await client.query(
            'SELECT * FROM event_roles WHERE event_id = $1 AND user_id = $2',
            [eventId, userId]
        );

        if (existingRole.rows.length > 0) {
            client.release();
            return res.status(409).json({ error: 'You are already registered for this event.' });
        }

        const result = await client.query(
            'INSERT INTO event_roles (role, user_id, event_id) VALUES ($1, $2, $3) RETURNING *',
            ['Participant', userId, eventId]
        );
        client.release();

        res.status(201).json({
            message: 'Successfully registered as a participant!',
            registration: result.rows[0]
        });

    } catch(err) {
        console.error(err);
        res.status(500).send('Server error during event registration.');
    }
});

app.put('/event-roles/:id/score', authenticateToken, async (req, res) => {
    const participantRoleId = req.params.id;
    const { userId: judgeId } = req.user;
    const { score } = req.body;
    
    if (score === undefined || typeof score !== 'number') {
        return res.status(400).json({ error: 'A valid score (number) is required.' });
    }

    try {
        const client = await pool.connect();

        const roleResult = await client.query('SELECT event_id FROM event_roles WHERE event_role_id = $1 AND role = $2', [participantRoleId, 'Participant']);
        if (roleResult.rows.length === 0) {
            client.release();
            return res.status(404).json({ error: 'Participant role not found.' });
        }
        const { event_id } = roleResult.rows[0];

        const judgeCheckResult = await client.query(
            'SELECT * FROM event_roles WHERE event_id = $1 AND user_id = $2 AND role = $3',
            [event_id, judgeId, 'Judge']
        );

        if (judgeCheckResult.rows.length === 0) {
            client.release();
            return res.status(403).json({ error: 'You are not authorized to submit scores for this event.' });
        }
        
        const updateResult = await client.query(
            'UPDATE event_roles SET score = $1 WHERE event_role_id = $2 RETURNING *',
            [score, participantRoleId]
        );
        client.release();

        res.status(200).json({
            message: 'Score updated successfully.',
            updatedRole: updateResult.rows[0]
        });

    } catch (err) {
        console.error(err);
        res.status(500).send('Server error while updating score.');
    }
});


app.listen(port, () => {
    console.log(`Server is running on http://localhost:${port}`);
});