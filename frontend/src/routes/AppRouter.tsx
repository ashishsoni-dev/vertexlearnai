import { Navigate, Route, Routes } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { HomePage } from '../features/public/HomePage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from '../features/auth/AuthPages';
import { AuthRoleGate } from './AuthRoleGate';
import { NotFoundPage } from './NotFoundPage';
import { CourseCatalogPage } from '../features/public/CourseCatalogPage';
import { CourseDetailsPage } from '../features/public/CourseDetailsPage';
import { InstructorLandingPage } from '../features/public/InstructorLandingPage';
import { ProgramsPage } from '../features/public/ProgramsPage';
import { ResourcesPage } from '../features/public/ResourcesPage';
import { StudentDashboardPage } from '../features/student/StudentDashboardPage';
import { CoursePlayerPage } from '../features/student/CoursePlayerPage';
import { AiTutorPage } from '../features/student/AiTutorPage';
import { AssignmentsPage } from '../features/student/AssignmentsPage';
import { QuizPage } from '../features/student/QuizPage';
import { StudentLearningCenterPage } from '../features/student/StudentLearningCenterPage';
import { StudentMyCoursesPage } from '../features/student/StudentMyCoursesPage';
import { CourseDiscussionsPage } from '../features/student/CourseDiscussionsPage';
import { InstructorDashboardPage } from '../features/instructor/InstructorDashboardPage';
import { InstructorOperationsPage } from '../features/instructor/InstructorOperationsPage';
import { InstructorCoursesPage } from '../features/instructor/CourseManagementPage';
import { InstructorCourseBuilderPage } from '../features/instructor/InstructorCourseBuilderPage';
import { AdminWorkspacePage } from '../features/admin/AdminWorkspacePage';
import { NotificationCenterPage } from '../features/shared/NotificationCenterPage';

export function AppRouter() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="courses" element={<CourseCatalogPage />} />
        <Route path="courses/:courseId" element={<CourseDetailsPage />} />
        <Route path="for-instructors" element={<InstructorLandingPage />} />
        <Route path="programs" element={<ProgramsPage />} />
        <Route path="resources" element={<ResourcesPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      <Route element={<AuthRoleGate role="student" />}>
        <Route path="/student" element={<WorkspaceLayout role="student" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<StudentDashboardPage />} />
          <Route path="courses" element={<StudentMyCoursesPage />} />
          <Route path="courses/:courseId/learn" element={<CoursePlayerPage />} />
          <Route path="courses/:courseId/discussions" element={<CourseDiscussionsPage />} />
          <Route path="ai-tutor" element={<AiTutorPage />} />
          <Route path="assignments" element={<AssignmentsPage />} />
          <Route path="quizzes/:quizId" element={<QuizPage />} />
          <Route path="learning-center" element={<StudentLearningCenterPage />} />
          <Route path="notifications" element={<NotificationCenterPage role="student" />} />
        </Route>
      </Route>

      <Route element={<AuthRoleGate role="instructor" />}>
        <Route path="/instructor" element={<WorkspaceLayout role="instructor" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<InstructorDashboardPage />} />
          <Route path="courses" element={<InstructorCoursesPage />} />
          <Route path="courses/new" element={<InstructorCourseBuilderPage />} />
          <Route path="courses/:courseId/edit" element={<InstructorCourseBuilderPage />} />
          <Route path="operations" element={<InstructorOperationsPage />} />
          <Route path="notifications" element={<NotificationCenterPage role="instructor" />} />
        </Route>
      </Route>

      <Route element={<AuthRoleGate role="admin" />}>
        <Route path="/admin" element={<WorkspaceLayout role="admin" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<AdminWorkspacePage section="dashboard" />} />
          <Route path="users" element={<AdminWorkspacePage section="users" />} />
          <Route path="courses/pending" element={<AdminWorkspacePage section="approvals" />} />
          <Route path="moderation" element={<AdminWorkspacePage section="moderation" />} />
          <Route path="analytics" element={<AdminWorkspacePage section="analytics" />} />
          <Route path="notifications" element={<NotificationCenterPage role="admin" />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
