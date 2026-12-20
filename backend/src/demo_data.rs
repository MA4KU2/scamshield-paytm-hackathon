use crate::schemas::{CheckPaymentRequest, Decision, DemoScenario, Language, PaymentContext, TxnType};

pub const DEMO_USER: &str = "u_demo_1";
pub const KIRANA_VPA: &str = "sharmakirana@paytm";
pub const KYC_COLLECT_VPA: &str = "kycrefund@okaxis";
pub const FAKE_CARE_MULE_VPA: &str = "custcare.refunds@ybl";
pub const ARREST_VPA: &str = "cbi.verify.cell@okicici";
pub const EXTRA_MULE_VPA: &str = "lottery.winner2026@okhdfc";

pub fn scenarios() -> Vec<DemoScenario> {
    vec![
        DemoScenario {
            id: "collect_kyc".to_string(),
            title: "KYC refund collect request".to_string(),
            description: "Caller says KYC is expiring; sends a collect request disguised as a refund.".to_string(),
            expected_decision: Decision::HardStop,
            payload: CheckPaymentRequest {
                user_id: DEMO_USER.to_string(),
                payee_vpa: KYC_COLLECT_VPA.to_string(),
                payee_name: Some("KYC Support Desk".to_string()),
                amount: 4999.0,
                txn_type: TxnType::Collect,
                note: Some("KYC refund - enter PIN to receive".to_string()),
                shared_message: Some(
                    "Dear customer your KYC is expiring today. Accept the request to get refund.".to_string(),
                ),
                context: PaymentContext {
                    on_active_call: true,
                    local_time: Some("2026-12-20T02:14:00+05:30".to_string()),
                    time_to_confirm_ms: Some(3200),
                },
                language: Language::Hi,
            },
        },
        DemoScenario {
            id: "fake_customer_care".to_string(),
            title: "Fake customer care 'service charge'".to_string(),
            description: "User searched for a helpline, a fake agent on the call asks for a Rs 4,999 service charge to a mule account.".to_string(),
            expected_decision: Decision::HardStop,
            payload: CheckPaymentRequest {
                user_id: DEMO_USER.to_string(),
                payee_vpa: FAKE_CARE_MULE_VPA.to_string(),
                payee_name: Some("Customer Care Helpdesk".to_string()),
                amount: 4999.0,
                txn_type: TxnType::Send,
                note: Some("service charge for refund processing".to_string()),
                shared_message: None,
                context: PaymentContext {
                    on_active_call: true,
                    local_time: Some("2026-12-20T14:10:00+05:30".to_string()),
                    time_to_confirm_ms: Some(2800),
                },
                language: Language::En,
            },
        },
        DemoScenario {
            id: "digital_arrest".to_string(),
            title: "Digital arrest: Rs 48,000 at 1:30 AM".to_string(),
            description: "Caller posing as CBI says an arrest warrant is pending and demands a 'verification deposit'.".to_string(),
            expected_decision: Decision::HardStop,
            payload: CheckPaymentRequest {
                user_id: DEMO_USER.to_string(),
                payee_vpa: ARREST_VPA.to_string(),
                payee_name: Some("CBI Verification Cell".to_string()),
                amount: 48000.0,
                txn_type: TxnType::Send,
                note: Some("security deposit".to_string()),
                shared_message: Some(
                    "This is CBI Cyber Cell. An arrest warrant has been issued in your name in a money laundering case. Stay on the video call and transfer the verification amount immediately or police will arrive. Do not tell anyone.".to_string(),
                ),
                context: PaymentContext {
                    on_active_call: true,
                    local_time: Some("2026-12-20T01:30:00+05:30".to_string()),
                    time_to_confirm_ms: Some(4100),
                },
                language: Language::Mr,
            },
        },
        DemoScenario {
            id: "normal_kirana".to_string(),
            title: "Rs 230 at the local kirana".to_string(),
            description: "Daytime payment to the neighbourhood store the user pays every week.".to_string(),
            expected_decision: Decision::Pass,
            payload: CheckPaymentRequest {
                user_id: DEMO_USER.to_string(),
                payee_vpa: KIRANA_VPA.to_string(),
                payee_name: Some("Sharma Kirana Store".to_string()),
                amount: 230.0,
                txn_type: TxnType::Send,
                note: None,
                shared_message: None,
                context: PaymentContext {
                    on_active_call: false,
                    local_time: Some("2026-12-20T11:30:00+05:30".to_string()),
                    time_to_confirm_ms: Some(14500),
                },
                language: Language::En,
            },
        },
    ]
}
