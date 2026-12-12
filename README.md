# PayWise - Online Money Transaction Application

[![PayWise](https://img.shields.io/badge/PayWise-Online%20Transaction%20App-blue)](https://pay-wise-mern-application.vercel.app/)
[![MERN Stack](https://img.shields.io/badge/MERN-Stack-green)](https://pay-wise-mern-application.vercel.app/)
[![Live Demo](https://img.shields.io/badge/Live-Demo-orange)](https://pay-wise-mern-application.vercel.app/)

## 🌟 Overview

**PayWise** is a comprehensive online money transaction application built with the MERN stack (MongoDB, Express.js, React.js, Node.js). It provides secure and seamless digital payment solutions with advanced financial management features.

## 🚀 Live Demo

**Visit the application:** [https://pay-wise-mern-application.vercel.app/](https://pay-wise-mern-application.vercel.app/)

## ✨ Key Features

### 💳 **Money Transfers**
- **UPI Payments**: Send money instantly using UPI IDs
- **Phone Number Transfers**: Transfer money using phone numbers
- **QR Payments**: Show your PayWise QR code, or scan someone else's to pay them, with an optional preset amount
- **Secure Transactions**: Password-protected transfers
- **Real-time Processing**: Instant money transfers

### 📊 **Financial Management**
- **Ask PayWise (assistant)**: tap the **?** button in the top corner and ask in plain words, for example "Where did my money go this month?", "How much did I pay Ravi?" or "Am I within my limits?". Each answer shows the transactions it is based on. It works only on your own transactions, on your device: nothing is sent to an AI service
- **Payment reminders**: set rent and other monthly payments up once; when one is due, Home shows it with the person, amount and category filled in, ready to pay with one tap and your password
- **AutoPay**: turn it on for a reminder (authorised once with your password) and PayWise pays it on the due day by itself. It never pays twice in a month, skips a month you already paid that person for that category, starts next month if the day has already passed, and when there isn't enough money it shows why and tries again later that month. Turn it off any time; AutoPay payments are labelled in your history
- **Suggestions for you**: Home points out a limit you're on course to pass (with the date), an unusually large payment, a category running well ahead of last month, payments that look monthly (and offers a reminder), and a limit worth setting, each with a one-tap action
- **Smart paying**: remembers the category and amounts you usually pay each person, and warns about a first payment to someone or a repeat of a payment made moments ago
- **Assistant commands**: "Pay Ravi 500 for food" opens that payment ready to confirm, and "Set food limit to 2k" asks before changing the limit
- **Calculator**: a built-in calculator with percent, brackets and a split-the-bill helper; it can send its answer straight to a payment
- **Spending Analysis**: Detailed category-wise spending insights
- **Transaction History**: Complete transaction records
- **Interactive Charts**: Visual spending trends and analytics
- **Category Management**: Custom and predefined categories

### 🎯 **Smart Features**
- **Spending Limits**: Set monthly limits for different categories
- **Limit Alerts**: Warnings at 80% of a category's monthly limit and when it is exceeded; counting restarts each calendar month
- **Balance Tracking**: Real-time account balance monitoring
- **User Dashboard**: Comprehensive financial overview

### 🔒 **Security Features**
- **JWT Authentication**: Secure user authentication
- **Password Protection**: Encrypted password storage
- **Fingerprint and Face ID**: after setting it up in Profile (with your password), log in, pay, download statements and turn on AutoPay with your fingerprint or face. It uses passkeys (WebAuthn): the phone or computer checks the finger or face and PayWise only gets a signed one-time answer, never the fingerprint or face. Only offered on devices where you set it up; the password always works too. Buttons use the device's own name (Face ID on iPhone, fingerprint or face unlock on Android, Windows Hello on Windows); Home suggests setting it up on devices that can use it, and the setup screen explains what to fix when it can't be used (for example when PayWise was opened inside WhatsApp or Instagram, or the phone has no screen lock)
- **Session Management**: Secure user sessions
- **Data Privacy**: User data protection

## 🛠️ Technology Stack

### **Frontend**
- **React.js**: Modern UI framework
- **Chart.js**: Interactive data visualization
- **Axios**: HTTP client for API calls
- **Hash-based navigation**: Screens work with the browser back button

### **Backend**
- **Node.js**: Server-side JavaScript runtime
- **Express.js**: Web application framework
- **MongoDB**: NoSQL database
- **Mongoose**: MongoDB object modeling

### **Authentication & Security**
- **JWT**: JSON Web Tokens for authentication
- **bcryptjs**: Password hashing
- **CORS**: Cross-origin resource sharing

### **Deployment**
- **Vercel**: Frontend hosting
- **Render**: Backend hosting
- **MongoDB Atlas**: Cloud database

## 📱 Features in Detail

### **User Registration & Login**
- Secure user registration with validation
- JWT-based authentication
- Password visibility toggle
- Edit your name and change your password
- **Fingerprint and Face ID** (Profile → Fingerprint and Face ID): set up per device; see and remove the devices that have it. Needs a phone or computer with a fingerprint reader, face unlock or Windows Hello, and the site served over https (or localhost)
- Email asked for at registration (existing accounts can add one under Profile → Recovery email)
- **Forgot password**: enter your email, UPI ID or phone number and a one-time reset link (valid for 30 minutes) is emailed to the registered address

### **Money Transfer System**
- Send money via UPI ID or phone number
- Password verification for transactions
- Real-time balance updates
- Transaction confirmation

### **QR Payments**
- Open **My QR code** from Home or Profile; add an amount if you want to ask for one
- The payer taps **Scan QR**, checks the name and amount, and confirms with their password
- The live camera works on `https` and on `localhost`. Over a plain `http` network address, take a photo of the code or choose a saved picture instead
- Codes work only inside PayWise: they are not real UPI codes

### **Category Management**
- Predefined categories (Shopping, Food, Rent, etc.)
- Custom category creation
- Category-wise spending tracking
- Spending limit management

### **Financial Analytics**
- Monthly spending trends
- Category-wise spending analysis
- Interactive donut and cash-flow bar charts, by period
- Spending vs receiving comparison

### **Transaction Management**
- Complete transaction history
- Detailed transaction views
- Search and filter transactions
- Export transaction data (CSV) and print reports to PDF. Every download asks for your password first (checked by the server); printing from the browser menu or Ctrl+P without it prints only a notice

## 🚀 Getting Started

### **Prerequisites**
- Node.js (v14.20 or higher)
- MongoDB running as a replica set, or MongoDB Atlas (money transfers use database transactions, which a standalone server does not support). For a local server, start `mongod` with `--replSet rs0`, run `rs.initiate()` once in `mongosh`, and add `?replicaSet=rs0` to `MONGO_URI`.
- npm or yarn

### **Installation**

1. **Clone the repository**
   ```bash
   git clone https://github.com/poreddysricharithareddy11/PayWise-MERN-Application.git
   cd PayWise-MERN-Application
   ```

2. **Install dependencies**
   ```bash
   # Install backend dependencies
   cd server
   npm install

   # Install frontend dependencies
   cd ../client
   npm install
   ```

3. **Environment Setup**
   ```bash
   # Backend (.env file in server directory)
   MONGO_URI=your_mongodb_connection_string
   JWT_SECRET=your_jwt_secret
   PORT=5000
   FRONTEND_URL=http://localhost:3000   # the website address; reset links point here
   # Email for password reset links (Brevo, free plan). Without these, locally the
   # link is printed in the server console instead of being emailed.
   BREVO_API_KEY=your_brevo_api_key
   MAIL_FROM=a-sender-you-verified-in-brevo@example.com
   # AutoPay works out the due day in this time zone (default Asia/Kolkata)
   APP_TIMEZONE=Asia/Kolkata

   # Frontend (.env file in client directory)
   # Needed in production. Leave unset locally: the app then uses port 5000 of the host that served it.
   REACT_APP_API_URL=https://your-api-host/api
   ```

**Viewing on a phone:** put the phone on the same Wi-Fi, set `ALLOW_LAN=true` in the server `.env`, leave `REACT_APP_API_URL` unset, and open `http://<computer-ip>:3000`. Your firewall must allow the two ports. Use test accounts only: the local connection is not encrypted.

4. **Run the application**
   ```bash
   # Start backend server
   cd server
   npm start

   # Start frontend (in new terminal)
   cd client
   npm start
   ```

## 📊 Database Schema

### **User Model**
```javascript
{
  name: String,
  phone: String,
  upiId: String,
  email: String,            // where password reset links go
  password: String,
  passkeys: [{ credentialId, publicKey, counter, transports, rpID, label, createdAt, lastUsedAt }], // fingerprint / Face ID devices (public keys only)
  resetTokenHash: String,   // SHA-256 of the current reset token; the token itself is only in the email
  resetTokenExpires: Date,
  balance: Number,
  categories: [{
    name: String,
    spent: Number,
    received: Number,
    type: String,
    limit: Number
  }],
  reminders: [{
    upiId: String,   // who to pay
    amount: Number,
    category: String,
    day: Number,     // day of the month, 1 to 28
    autopay: Boolean,  // pay automatically on the day
    autopayFrom: String,        // first month AutoPay may pay ('YYYY-MM')
    autopayPaidPeriod: String,  // last month AutoPay dealt with
    autopayStatus: String,      // 'paid', 'skipped' or 'failed'
    autopayNote: String,        // why it failed or was skipped
    autopayAt: Date             // last attempt
  }]
}
```

### **Transaction Model**
```javascript
{
  senderId: ObjectId,
  receiverId: ObjectId,
  amount: Number,
  category: String,
  timestamp: Date,
  requestId: String, // stops a retried payment being charged twice
  via: String,       // 'autopay' when AutoPay made the payment
  messages: [{
    sender: ObjectId,
    message: String,
    timestamp: Date
  }]
}
```

## 🔧 API Endpoints

All endpoints except register, login, the fingerprint login ones, forgot-password and reset-password need the token in the `x-auth-token` header.

### **Authentication and profile**
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login (UPI ID or phone number)
- `GET /api/auth` - Current user
- `PUT /api/auth/profile` - Change your name
- `PUT /api/auth/password` - Change your password
- `PUT /api/auth/email` - Add or change your recovery email (needs your password)
- `POST /api/auth/verify-password` - Check your password, or `biometric` proof, before a download (wrong password: 403, so you stay logged in)
- `POST /api/auth/forgot-password` - Email a reset link (email, UPI ID or phone number); the answer is the same whether or not the account exists
- `POST /api/auth/reset-password` - Set a new password with the token from the link (works once, for 30 minutes). Also turns off fingerprint / Face ID on the account, in case someone who knew the old password had added their own device

### **Fingerprint and Face ID**
- `GET /api/auth/biometric` - Devices with fingerprint / Face ID set up
- `POST /api/auth/biometric/register/options` - Start setting up on this device (needs `password`)
- `POST /api/auth/biometric/register` - Finish setting up (`{ challengeId, response, label }`)
- `DELETE /api/auth/biometric/:id` - Remove a device
- `POST /api/auth/biometric/login/options` and `POST /api/auth/biometric/login` - Log in with fingerprint / Face ID
- `POST /api/auth/biometric/confirm/options` - A one-time challenge for a payment, download or AutoPay

Paying (`/api/send`), downloads (`/api/auth/verify-password`) and AutoPay accept either `password` or `biometric: { challengeId, response }`. Each challenge works once, for 5 minutes, and only from the PayWise website (`FRONTEND_URL`).

### **Transactions**
- `GET /api/lookup?identifier=` - Name behind a UPI ID or phone number
- `POST /api/send` - Send money
- `GET /api/transactions/history/:userId` - Transaction history
- `GET /api/transactions/:id` - Single transaction
- `POST /api/transactions/message/:id` - Add a message to a transaction

### **Balance and categories**
- `GET /api/balance/:userId` - Balance and categories
- `GET /api/categories/:userId` - Categories
- `POST /api/categories/:userId` - Add category
- `DELETE /api/categories/:userId/:categoryName` - Delete a custom category
- `PUT /api/categories/:userId/:categoryName/set-limit` - Set or remove a limit

### **Reminders**
- `GET /api/reminders` - Your monthly payment reminders
- `POST /api/reminders` - Add one (UPI ID or phone number, amount, category, day 1 to 28)
- `PUT /api/reminders/:id/autopay` - Turn AutoPay on (`{ enabled: true, password }`) or off (`{ enabled: false }`)
- `DELETE /api/reminders/:id` - Remove one

`POST /api/reminders` also takes `autopay: true` with `password` to set up AutoPay in one step. AutoPay runs when the server starts, every 15 minutes, and whenever the payer's app loads reminders, so on a host that sleeps when idle a due payment is made as soon as the app is opened.

### **Analytics**
- `GET /api/analysis/:userId` - Totals by category
- `GET /api/analytics/:userId/monthly-spending` - Monthly spending data

## 🌐 Deployment

### **Frontend (Vercel)**
1. Connect GitHub repository to Vercel
2. Set environment variables
3. Deploy automatically on push

### **Backend (Render)**
1. Connect GitHub repository to Render
2. Set environment variables: `MONGO_URI`, `JWT_SECRET`, `FRONTEND_URL`, and for reset emails `BREVO_API_KEY` and `MAIL_FROM` (Render's free plan blocks email over SMTP, which is why an HTTP email service is used)
3. Configure build settings

### **Database (MongoDB Atlas)**
1. Create MongoDB Atlas cluster
2. Configure network access
3. Set up database users

## 📈 Interface

- **Responsive Design**: Sidebar layout on computers, bottom navigation on phones
- **Light and dark themes**
- **Live Updates**: Balance and history refresh while the app is open

## 🔐 Security Measures

- **Password hashing** with bcrypt
- **Server-side input validation**
- **Atomic transfers** using MongoDB transactions
- **Rate limiting** on password attempts and recipient lookups (in memory, per server process)
- **HTTPS** is provided by the hosting platform in production; local development is plain HTTP

Not yet implemented: Content Security Policy and offline support.

## 🧪 Tests

```bash
cd client
npm test
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 📞 Support

For support and questions:
- **Email**: support@paywise.com
- **GitHub Issues**: [Create an issue](https://github.com/poreddysricharithareddy11/PayWise-MERN-Application/issues)

## 🙏 Acknowledgments

- React.js community
- MongoDB Atlas for database hosting
- Vercel for frontend hosting
- Render for backend hosting

---

**PayWise** - Making digital payments simple, secure, and smart! 💳✨

*Built with ❤️ using the MERN stack*
