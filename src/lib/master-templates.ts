export interface MasterTemplateDef {
  code: string;
  name: string;
  round: number;
  category: string;
  bodyText: string;
}

export const MASTER_ENGLISH_TEMPLATES: MasterTemplateDef[] = [
  {
    "code": "MASTER_P01",
    "name": "P01 — PERSONAL INFORMATION INACCURACY",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF INACCURATE PERSONAL IDENTIFYING INFORMATION\n\nTo Whom It May Concern:\n\nI am submitting this formal dispute under the Fair Credit Reporting Act, 15 U.S.C. §1681i, concerning inaccurate personal identifying information appearing in my consumer credit file.\n\nThe information requiring investigation is:\n\n{{ACCOUNTS_LIST}}\n\nThe disputed information is:\n\n{{REPORTED_INFORMATION}}\n\nThe accurate information is:\n\n{{CORRECT_INFORMATION}}\n\nThis discrepancy creates a potential risk of inaccurate file matching, mixed-file reporting, or improper association of information belonging to another individual.\n\nI request that you conduct a reasonable reinvestigation, review the supporting documentation, and correct or delete any personal identifying information that cannot be verified as accurate and belonging to me.\n\nPlease provide the written results of your reinvestigation and an updated copy of my consumer report.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P02",
    "name": "P02 — ACCOUNT DOES NOT BELONG TO CONSUMER",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF ACCOUNT OWNERSHIP AND LIABILITY\n\nTo Whom It May Concern:\n\nI formally dispute the accuracy and attribution of the following account appearing in my consumer credit file:\n\n{{ACCOUNTS_LIST}}\n\nI do not recognize this account as an obligation for which I am legally responsible.\n\nI dispute the attribution of this account to my consumer file and request a reasonable reinvestigation under 15 U.S.C. §1681i.\n\nPlease investigate the basis upon which this account was associated with my identity, including the relevant identifying information and account records used to establish the reporting relationship.\n\nI request that you review all relevant information provided with this dispute and determine whether the account is accurately attributable to me.\n\nIf the disputed information is inaccurate, incomplete, or cannot be verified, it must be corrected or deleted as required by the FCRA.\n\nPlease provide the written results of your investigation.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P03",
    "name": "P03 — DUPLICATE ACCOUNT REPORTING",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: DISPUTE OF DUPLICATE ACCOUNT REPORTING\n\nTo Whom It May Concern:\n\nI dispute the reporting of potentially duplicate account information in my consumer credit file.\n\nThe accounts in question are:\n\n{{ACCOUNTS_LIST}}\n\nThe information appears to represent duplicate reporting of the same underlying obligation.\n\nThe reporting of the same obligation as multiple independent debts may materially misrepresent my outstanding liabilities.\n\nI request a reasonable reinvestigation under 15 U.S.C. §1681i to determine:\n\n1. Whether the accounts represent separate legal obligations.\n2. Whether the accounts share the same underlying debt.\n3. Whether a transfer, assignment, or sale has been accurately reflected.\n4. Whether the reported balances and account statuses are being duplicated.\n\nPlease correct or delete any information that is inaccurate, incomplete, or cannot be verified.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P04",
    "name": "P04 — INCORRECT BALANCE",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF INACCURATE ACCOUNT BALANCE\n\nTo Whom It May Concern:\n\nI dispute the balance reported for the following account:\n\n{{ACCOUNTS_LIST}}\n\nThe reported balance is:\n\n{{REPORTED_INFORMATION}}\n\nThe basis of my dispute is:\n\n{{DISPUTE_REASON}}\n\nThe information and documentation supporting my dispute are:\n\n{{EVIDENCE_LIST}}\n\nThe reported balance appears inconsistent with the available account information.\n\nI request a reasonable reinvestigation under 15 U.S.C. §1681i, including review of the relevant balance information supplied by the furnisher.\n\nPlease determine whether the reported principal, payments, credits, fees, and other applicable adjustments have been accurately reflected.\n\nAny balance found to be inaccurate or incomplete must be corrected.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P05",
    "name": "P05 — INCORRECT PAYMENT HISTORY",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: DISPUTE OF INACCURATE PAYMENT HISTORY\n\nTo Whom It May Concern:\n\nI formally dispute the payment history reported for:\n\n{{ACCOUNTS_LIST}}\n\nThe specific reporting discrepancy is:\n\n{{DISPUTE_REASON}}\n\nThe reported payment information does not accurately reflect the account history according to the supporting documentation.\n\nI request that you conduct a reasonable reinvestigation under 15 U.S.C. §1681i and review the relevant payment history, payment dates, amounts, and account status.\n\nPlease correct any inaccurate late-payment notations, payment status codes, or historical reporting.\n\nIf the disputed information cannot be verified as accurate and complete, please delete or modify the affected information as required by the FCRA.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P06",
    "name": "P06 — DOFD / RE-AGING",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF DATE OF FIRST DELINQUENCY\n\nTo Whom It May Concern:\n\nI dispute the Date of First Delinquency (DOFD) associated with:\n\n{{ACCOUNTS_LIST}}\n\nThe reported date is:\n\n{{REPORTED_INFORMATION}}\n\nThe basis for this dispute is:\n\n{{DISPUTE_REASON}}\n\nThe Date of First Delinquency is material to the lawful reporting period of a delinquent account.\n\nUnder 15 U.S.C. §1681c(c) and §1681s-2(a)(5), the applicable date must accurately reflect the delinquency that immediately preceded collection activity, charge-off, or a similar action, as applicable.\n\nI request that you investigate the accuracy of the reported delinquency date and correct any inaccurate date information.\n\nA payment, transfer, sale, or change in account ownership must not be used to improperly restart the reporting period.\n\nPlease provide the written results of your reinvestigation.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P07",
    "name": "P07 — CHARGE-OFF REPORTING",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF CHARGE-OFF ACCOUNT REPORTING\n\nTo Whom It May Concern:\n\nI dispute the accuracy and completeness of the following account reported as a Charge-Off:\n\n{{ACCOUNTS_LIST}}\n\nThe specific disputed information is:\n\n{{DISPUTE_REASON}}\n\nA Charge-Off designation does not eliminate the requirement that all information furnished to consumer reporting agencies be accurate and complete.\n\nI request a reasonable reinvestigation under 15 U.S.C. §1681i, including examination of:\n\n1. The reported account balance.\n2. The payment history.\n3. The date of first delinquency.\n4. The account opening and closing dates.\n5. The charge-off date and amount.\n6. Any subsequent transfers, payments, or adjustments.\n7. The accuracy and consistency of the information reported.\n\nUnder 15 U.S.C. §1681s-2, furnishers are subject to applicable duties concerning the accuracy and integrity of information furnished to consumer reporting agencies.\n\nPlease correct or delete any inaccurate, incomplete, or unverifiable information as required by law.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P08",
    "name": "P08 — COLLECTION ACCOUNT",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF COLLECTION ACCOUNT\n\nTo Whom It May Concern:\n\nI dispute the accuracy and completeness of the collection account identified below:\n\n{{ACCOUNTS_LIST}}\n\nMy specific grounds for dispute are:\n\n{{DISPUTE_REASON}}\n\nI request that you conduct a reasonable reinvestigation under 15 U.S.C. §1681i and examine the information supplied by the collection agency or other furnisher.\n\nThe investigation should address the accuracy of the account attribution, reported balance, dates, account status, and ownership information.\n\nIf the account is inaccurate, incomplete, or cannot be verified, please correct or delete the affected information.\n\nThis dispute does not constitute an acknowledgment of liability for the disputed obligation.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P09",
    "name": "P09 — UNRECOGNIZED HARD INQUIRY",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF UNAUTHORIZED OR UNRECOGNIZED CREDIT INQUIRY\n\nTo Whom It May Concern:\n\nI dispute the following inquiry appearing in my consumer credit file:\n\n{{ACCOUNTS_LIST}}\n\nI do not recognize this inquiry and dispute whether the requesting entity had a permissible purpose under 15 U.S.C. §1681b.\n\nPlease investigate the identity of the requesting entity, the date of the inquiry, and the permissible purpose under which my consumer report was obtained.\n\nPlease correct or remove the inquiry if the investigation establishes that no permissible purpose existed or that the information is otherwise inaccurate.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P10",
    "name": "P10 — CLOSED ACCOUNT REPORTED INCORRECTLY",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: DISPUTE OF INACCURATE ACCOUNT STATUS\n\nTo Whom It May Concern:\n\nI dispute the account status reported for:\n\n{{ACCOUNTS_LIST}}\n\nThe reported status is:\n\n{{REPORTED_INFORMATION}}\n\nThe accurate information and supporting basis are:\n\n{{DISPUTE_REASON}}\n\nI request a reasonable reinvestigation under 15 U.S.C. §1681i to determine whether the account's open, closed, paid, settled, or delinquent status is accurately reported.\n\nPlease correct all affected account information.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P11",
    "name": "P11 — IDENTITY THEFT",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: IDENTITY THEFT DISPUTE AND REQUEST FOR BLOCKING\n\nTo Whom It May Concern:\n\nI am submitting this notice concerning information in my consumer file that resulted from identity theft.\n\nThe affected information is:\n\n{{ACCOUNTS_LIST}}\n\nI did not authorize or incur the transactions or obligations identified in this dispute.\n\nI am submitting the supporting identity theft documentation identified below:\n\n{{EVIDENCE_LIST}}\n\nPursuant to 15 U.S.C. §1681c-2, I request that the applicable information be blocked from my consumer report upon satisfaction of the statutory requirements.\n\nPlease provide written confirmation of the action taken.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P12",
    "name": "P12 — OBSOLETE INFORMATION",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: DISPUTE OF INFORMATION EXCEEDING THE PERMISSIBLE REPORTING PERIOD\n\nTo Whom It May Concern:\n\nI dispute the continued reporting of:\n\n{{ACCOUNTS_LIST}}\n\nThe information appears to exceed the applicable reporting period under 15 U.S.C. §1681c.\n\nThe relevant dates and basis for my dispute are:\n\n{{DISPUTE_REASON}}\n\nI request that you investigate the applicable reporting period, including the legally relevant date of commencement of the delinquency.\n\nIf the information is no longer legally reportable, please remove it from my consumer file.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P13",
    "name": "P13 — CONTRADICTORY INFORMATION BETWEEN BUREAUS",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: DISPUTE OF INCONSISTENT ACCOUNT INFORMATION\n\nTo Whom It May Concern:\n\nI dispute the accuracy of the following account information:\n\n{{ACCOUNTS_LIST}}\n\nThe information reported by the consumer reporting agencies contains material discrepancies concerning:\n\n{{DISPUTE_REASON}}\n\nThese discrepancies include differences in dates, balances, payment history, account status, or other material account information.\n\nI request that you conduct a reasonable reinvestigation of the specific information appearing in your files.\n\nThe fact that another consumer reporting agency reports different information does not, by itself, establish which information is correct. However, the discrepancies require examination against the available supporting records.\n\nPlease correct any inaccurate or incomplete information.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P14",
    "name": "P14 — CREDIT CARD ISSUED WITHOUT ORIGINAL REQUEST",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: DISPUTE OF CREDIT ACCOUNT ORIGIN, ISSUANCE AND REPORTED LIABILITY\n\nTo Whom It May Concern:\n\nI dispute the origin, authorization, and reported liability associated with the following credit account:\n\n{{ACCOUNTS_LIST}}\n\nI did not submit an original application or request for the issuance of this credit card.\n\nThe card was subsequently received and activated. However, the circumstances surrounding its issuance, contractual acceptance, and the alleged obligation require examination.\n\nUnder 15 U.S.C. §1642 and Regulation Z, 12 C.F.R. §1026.12(a), credit card issuance is subject to specific restrictions concerning unsolicited issuance.\n\nI request that the investigation address:\n\n1. Whether an original oral or written application existed.\n2. The circumstances under which the card was issued.\n3. The activation process and associated records.\n4. The applicable contractual terms.\n5. The transactions allegedly attributable to me.\n6. The calculation of the reported balance.\n7. The date of first delinquency and charge-off information.\n\nThe fact that a card was activated should not be treated as automatic proof of every disputed contractual term, transaction, or reported amount.\n\nPlease investigate the accuracy and completeness of the account information and correct any reporting that cannot be substantiated.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_P15",
    "name": "P15 — INADEQUATE OR INCOMPLETE REINVESTIGATION",
    "round": 1,
    "category": "MASTER_R1",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FORMAL DISPUTE OF UNRESOLVED CREDIT REPORTING INACCURACIES\n\nTo Whom It May Concern:\n\nI previously disputed the following information:\n\n{{ACCOUNTS_LIST}}\n\nMy previous dispute was submitted on:\n\n{{PREVIOUS_DISPUTE_DATE}}\n\nThe reported result was:\n\n{{PREVIOUS_RESULT}}\n\nHowever, the specific inaccuracies identified in my original dispute remain unresolved.\n\nThe outstanding discrepancies are:\n\n{{DISPUTE_REASON}}\n\nThe supporting documentation is:\n\n{{EVIDENCE_LIST}}\n\nUnder 15 U.S.C. §1681i, a consumer reporting agency must conduct a reasonable reinvestigation of disputed information.\n\nA response stating only that an item was verified does not resolve the specific factual discrepancies identified in this dispute.\n\nI request a new review of the specific information and supporting evidence identified herein.\n\nPlease provide the results and any required corrections.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_S01",
    "name": "S01 — SECOND ROUND: ACCOUNT VERIFIED",
    "round": 2,
    "category": "MASTER_R2",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: SECOND FORMAL DISPUTE — UNRESOLVED AND MATERIALLY INACCURATE ACCOUNT INFORMATION\n\nTo Whom It May Concern:\n\nI am submitting this second formal dispute concerning the account identified below:\n\n{{ACCOUNTS_LIST}}\n\nMy initial dispute was submitted on {{PREVIOUS_DISPUTE_DATE}}.\n\nYour response dated {{PREVIOUS_RESPONSE_DATE}} indicated that the account was verified.\n\nHowever, the specific inaccuracies identified in my initial dispute remain unresolved.\n\nYour response did not address the following material discrepancies:\n\n{{DISPUTE_REASON}}\n\nThe supporting documentation includes:\n\n{{EVIDENCE_LIST}}\n\nPursuant to 15 U.S.C. §1681i, I request a reasonable reinvestigation that addresses each disputed element individually.\n\nThe previous verification result does not eliminate the obligation to ensure that the information maintained in my consumer file is accurate and complete.\n\nPlease investigate the identified discrepancies and correct or delete information that is inaccurate, incomplete, or cannot be verified.\n\nPlease provide the written results of this reinvestigation.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_S02",
    "name": "S02 — SECOND ROUND: PARTIAL CORRECTION",
    "round": 2,
    "category": "MASTER_R2",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: SECOND DISPUTE — INCOMPLETE CORRECTION OF PREVIOUSLY DISPUTED INFORMATION\n\nTo Whom It May Concern:\n\nI acknowledge that certain information concerning the account identified below was modified following my previous dispute.\n\nAccount:\n\n{{ACCOUNTS_LIST}}\n\nHowever, the correction was incomplete.\n\nThe remaining inaccurate information is:\n\n{{DISPUTE_REASON}}\n\nThe corrected information should reflect:\n\n{{CORRECT_INFORMATION}}\n\nPlease conduct a reasonable reinvestigation under 15 U.S.C. §1681i and address the remaining discrepancies.\n\nA partial correction does not resolve the portions of the account that continue to be reported inaccurately.\n\nPlease provide the written results and an updated copy of my consumer report.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_S03",
    "name": "S03 — SECOND ROUND: METHOD OF VERIFICATION",
    "round": 2,
    "category": "MASTER_R2",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: REQUEST FOR DESCRIPTION OF REINVESTIGATION PROCEDURE\n\nTo Whom It May Concern:\n\nFollowing the completion of your reinvestigation concerning:\n\n{{ACCOUNTS_LIST}}\n\nI am exercising my rights under 15 U.S.C. §1681i(a)(7).\n\nYour previous investigation result indicated:\n\n{{PREVIOUS_RESULT}}\n\nI request a description of the procedure used to determine the accuracy and completeness of the disputed information.\n\nSpecifically, please identify:\n\n1. The business or furnisher contacted during the reinvestigation.\n2. The address and telephone number of the furnisher, if reasonably available.\n3. The procedure used to review and evaluate the disputed information.\n4. The manner in which the specific evidence and discrepancies submitted with my dispute were considered.\n\nThis request concerns the description of the reinvestigation procedure required by the FCRA. It is not a request to impose a document-production obligation beyond the statute.\n\nPlease provide the requested description within the statutory period of 15 days after receipt of this request.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_S04",
    "name": "S04 — SECOND ROUND: NO RESULTS RECEIVED",
    "round": 2,
    "category": "MASTER_R2",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: FAILURE TO PROVIDE REINVESTIGATION RESULTS\n\nTo Whom It May Concern:\n\nI submitted a formal dispute concerning:\n\n{{ACCOUNTS_LIST}}\n\nThe dispute was received on:\n\n{{PREVIOUS_DISPUTE_DATE}}\n\nAs of the date of this communication, I have not received the required results of the reinvestigation.\n\nUnder 15 U.S.C. §1681i(a)(1), consumer reporting agencies are generally required to complete a reinvestigation within 30 days, subject to applicable statutory extensions.\n\nI request written confirmation of the status and results of the investigation.\n\nPlease also provide an updated copy of my consumer report reflecting any corrections made.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_S05",
    "name": "S05 — SECOND ROUND: FRIVOLOUS OR IRRELEVANT DETERMINATION",
    "round": 2,
    "category": "MASTER_R2",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: REQUEST FOR SPECIFIC EXPLANATION OF FRIVOLOUS OR IRRELEVANT DISPUTE DETERMINATION\n\nTo Whom It May Concern:\n\nI received your notice dated {{PREVIOUS_RESPONSE_DATE}} indicating that my dispute concerning the following account was considered frivolous or irrelevant:\n\n{{ACCOUNTS_LIST}}\n\nI dispute that determination.\n\nThe specific information challenged was:\n\n{{DISPUTE_REASON}}\n\nThe documentation submitted included:\n\n{{EVIDENCE_LIST}}\n\nUnder 15 U.S.C. §1681i(a)(3), a consumer reporting agency must provide notice of a frivolous or irrelevant determination and identify the reasons for that determination, together with the information necessary to investigate the dispute.\n\nI request that you identify the specific deficiency relied upon and explain what additional information, if any, is necessary to investigate the disputed item.\n\nI am prepared to provide relevant additional documentation where appropriate.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  },
  {
    "code": "MASTER_S06",
    "name": "S06 — SECOND ROUND: NEW EVIDENCE",
    "round": 2,
    "category": "MASTER_R2",
    "bodyText": "{{CLIENT_NAME}}\n{{CLIENT_ADDRESS}}\nSSN (Last 4): XXX-XX-{{CLIENT_SSN4}} | DOB: {{CLIENT_DOB}}\n\n{{DATE}}\n\n{{BUREAU_NAME}}\n{{BUREAU_ADDRESS}}\n\nRE: SUPPLEMENTAL DISPUTE WITH ADDITIONAL DOCUMENTARY EVIDENCE\n\nTo Whom It May Concern:\n\nI am submitting this supplemental dispute concerning:\n\n{{ACCOUNTS_LIST}}\n\nMy previous dispute was submitted on {{PREVIOUS_DISPUTE_DATE}}.\n\nThe previous result was:\n\n{{PREVIOUS_RESULT}}\n\nI am now submitting additional evidence that materially addresses the accuracy of the disputed information.\n\nNew evidence:\n\n{{NEW_EVIDENCE}}\n\nThe specific reporting discrepancies requiring investigation are:\n\n{{DISPUTE_REASON}}\n\nPlease conduct a reasonable reinvestigation under 15 U.S.C. §1681i, considering the additional documentation and the specific facts identified in this submission.\n\nPlease correct or delete any information found to be inaccurate, incomplete, or unverifiable.\n\nSincerely,\n\n{{CLIENT_NAME}}"
  }
];
